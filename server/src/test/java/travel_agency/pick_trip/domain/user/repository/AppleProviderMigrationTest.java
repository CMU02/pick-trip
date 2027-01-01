package travel_agency.pick_trip.domain.user.repository;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.hibernate.SessionFactory;
import org.hibernate.boot.model.naming.PhysicalNamingStrategySnakeCaseImpl;
import org.hibernate.cfg.Configuration;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.mysql.MySQLContainer;
import travel_agency.pick_trip.domain.user.entity.OAuthProvider;
import travel_agency.pick_trip.domain.user.entity.User;

/**
 * users.provider 는 만든 시점에 따라 ENUM 일 수도 VARCHAR 일 수도 있다. 어느 쪽이든 V13 뒤에 Apple 회원을 저장할 수
 * 있고 기존 회원이 그대로인지 실제 MySQL 로 확인한다.
 */
@Testcontainers
class AppleProviderMigrationTest {

    @Container
    static final MySQLContainer MYSQL = new MySQLContainer("mysql:8.4");

    private final DriverManagerDataSource dataSource =
            new DriverManagerDataSource(MYSQL.getJdbcUrl(), MYSQL.getUsername(), MYSQL.getPassword());
    private final JdbcTemplate jdbc = new JdbcTemplate(dataSource);

    @BeforeEach
    void dropTables() {
        jdbc.execute("DROP TABLE IF EXISTS users, flyway_schema_history");
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', textBlock = """
            enum('GOOGLE','KAKAO')         | enum('GOOGLE','KAKAO','APPLE') | utf8mb4_0900_ai_ci
            enum('KAKAO','GOOGLE')         | enum('KAKAO','GOOGLE','APPLE') | utf8mb4_0900_ai_ci
            enum('APPLE','GOOGLE','KAKAO') | enum('APPLE','GOOGLE','KAKAO') | utf8mb4_0900_ai_ci
            varchar(20)                    | varchar(20)                    | utf8mb4_0900_ai_ci
            enum('GOOGLE','KAKAO')         | enum('GOOGLE','KAKAO','APPLE') | utf8mb4_bin
            """)
    @DisplayName("V13 뒤에는 Apple 회원을 저장할 수 있고, 기존 값과 NOT NULL, 문자 정렬은 그대로다.")
    void allowsAppleAndKeepsExistingRows(String before, String after, String collation) {
        // given: V12 까지 적용된 users
        createUsers(before + " COLLATE " + collation + " NOT NULL");
        insert("KAKAO", "kakao-1");
        insert("GOOGLE", "google-1");

        // when
        migrate();

        // then
        assertThat(providers()).containsExactlyInAnyOrder("KAKAO:kakao-1", "GOOGLE:google-1");
        Map<String, Object> column = column();
        assertThat(column.get("COLUMN_TYPE")).isEqualTo(after);
        assertThat(column.get("IS_NULLABLE")).isEqualTo("NO");
        assertThat(column.get("COLLATION_NAME")).isEqualTo(collation);
        assertThatThrownBy(() -> insert(null, "no-provider")).isInstanceOf(DataAccessException.class);
        try (SessionFactory sessionFactory = validatedSessionFactory()) {
            sessionFactory.inTransaction(session -> session.persist(User.builder()
                    .provider(OAuthProvider.APPLE).providerUserId("apple-1").nickname("여행자").build()));
            List<OAuthProvider> loaded = sessionFactory.fromSession(session -> session
                    .createSelectionQuery("select u.provider from User u", OAuthProvider.class).getResultList());
            assertThat(loaded).containsExactlyInAnyOrder(
                    OAuthProvider.KAKAO, OAuthProvider.GOOGLE, OAuthProvider.APPLE);
        }
    }

    @Test
    @DisplayName("V13 은 같은 계정을 두 번 저장하지 못하게 하는 유니크 제약을 남긴다.")
    void keepsUniqueConstraint() {
        // given
        createUsers("enum('GOOGLE','KAKAO') NOT NULL");

        // when
        migrate();
        insert("APPLE", "same");

        // then
        assertThatThrownBy(() -> insert("APPLE", "same")).isInstanceOf(DataAccessException.class);
    }

    private void migrate() {
        Flyway.configure()
                .dataSource(dataSource)
                .baselineOnMigrate(true)
                .baselineVersion("12")
                .target("13")
                .load()
                .migrate();
    }

    private void createUsers(String providerColumn) {
        jdbc.execute("""
                CREATE TABLE users (
                    uid binary(16) NOT NULL,
                    provider %s,
                    provider_user_id varchar(100) NOT NULL,
                    email varchar(255) DEFAULT NULL,
                    nickname varchar(50) NOT NULL,
                    profile_image_url varchar(500) DEFAULT NULL,
                    role enum('ADMIN','USER') NOT NULL,
                    deleted bit(1) NOT NULL,
                    deleted_at datetime(6) DEFAULT NULL,
                    created_at datetime(6) NOT NULL,
                    updated_at datetime(6) NOT NULL,
                    PRIMARY KEY (uid),
                    UNIQUE KEY uk_users_provider_provider_user_id (provider, provider_user_id)
                )""".formatted(providerColumn));
    }

    private void insert(String provider, String providerUserId) {
        jdbc.update("""
                INSERT INTO users (uid, provider, provider_user_id, nickname, role, deleted, created_at, updated_at)
                VALUES (UUID_TO_BIN(?), ?, ?, '회원', 'USER', 0, NOW(6), NOW(6))""",
                UUID.randomUUID().toString(), provider, providerUserId);
    }

    private List<String> providers() {
        return jdbc.queryForList("SELECT CONCAT(provider, ':', provider_user_id) FROM users", String.class);
    }

    private Map<String, Object> column() {
        return jdbc.queryForMap("""
                SELECT COLUMN_TYPE, IS_NULLABLE, COLLATION_NAME FROM information_schema.COLUMNS
                WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'provider'""");
    }

    /** 앱과 같은 이름 규칙과 {@code ddl-auto: validate} 로 연다. 컬럼이 엔티티와 다르면 여기서 실패한다. */
    private static SessionFactory validatedSessionFactory() {
        return new Configuration()
                .addAnnotatedClass(User.class)
                .setPhysicalNamingStrategy(new PhysicalNamingStrategySnakeCaseImpl())
                .setProperty("hibernate.connection.url", MYSQL.getJdbcUrl())
                .setProperty("hibernate.connection.username", MYSQL.getUsername())
                .setProperty("hibernate.connection.password", MYSQL.getPassword())
                .setProperty("hibernate.hbm2ddl.auto", "validate")
                .buildSessionFactory();
    }
}
