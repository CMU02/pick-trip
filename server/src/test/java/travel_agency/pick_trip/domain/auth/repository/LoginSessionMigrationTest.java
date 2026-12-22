package travel_agency.pick_trip.domain.auth.repository;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDateTime;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.hibernate.SessionFactory;
import org.hibernate.boot.model.naming.PhysicalNamingStrategySnakeCaseImpl;
import org.hibernate.cfg.Configuration;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.mysql.MySQLContainer;
import travel_agency.pick_trip.domain.auth.entity.LoginSession;

/**
 * 배포로 기존 회원이 로그아웃되지 않는지 V9 를 실제 MySQL 에 적용해 확인한다.
 * 다른 테스트는 엔티티로 스키마를 만들어 마이그레이션 SQL 을 거치지 않는다.
 */
@Testcontainers
class LoginSessionMigrationTest {

    private static final LocalDateTime EXPIRES_AT = LocalDateTime.of(2027, 1, 5, 12, 0);
    private static final LocalDateTime ROTATED_AT = LocalDateTime.of(2026, 12, 22, 12, 0, 0, 123_456_000);

    @Container
    static final MySQLContainer MYSQL = new MySQLContainer("mysql:8.4");

    @Test
    @DisplayName("V9 는 기존 토큰을 id 가 회원 id 와 같은 세션으로 옮기고, 엔티티 검증을 통과하는 테이블을 만든다.")
    void copiesRefreshTokensAndMatchesEntity() {
        // given: V8 까지 적용된 refresh_tokens
        DriverManagerDataSource dataSource =
                new DriverManagerDataSource(MYSQL.getJdbcUrl(), MYSQL.getUsername(), MYSQL.getPassword());
        JdbcTemplate jdbc = new JdbcTemplate(dataSource);
        jdbc.execute("""
                CREATE TABLE refresh_tokens (
                    user_id binary(16) NOT NULL,
                    token varchar(512) NOT NULL,
                    expires_at datetime(6) NOT NULL,
                    previous_token varchar(512) NULL,
                    rotated_at datetime(6) NULL,
                    PRIMARY KEY (user_id)
                )""");
        UUID rotatedUser = UUID.randomUUID();
        UUID newUser = UUID.randomUUID();
        String insert = "INSERT INTO refresh_tokens VALUES (UUID_TO_BIN(?), ?, ?, ?, ?)";
        jdbc.update(insert, rotatedUser.toString(), "current", EXPIRES_AT, "previous", ROTATED_AT);
        jdbc.update(insert, newUser.toString(), "first", EXPIRES_AT, null, null);

        // when
        Flyway.configure()
                .dataSource(dataSource)
                .baselineOnMigrate(true)
                .baselineVersion("8")
                .target("9")
                .load()
                .migrate();

        // then
        try (SessionFactory sessionFactory = validatedSessionFactory()) {
            sessionFactory.inSession(session -> {
                assertThat(session.find(LoginSession.class, rotatedUser)).usingRecursiveComparison()
                        .isEqualTo(migrated(rotatedUser, "previous", "current"));
                assertThat(session.find(LoginSession.class, newUser)).usingRecursiveComparison()
                        .isEqualTo(LoginSession.of(newUser, newUser, null, "first", EXPIRES_AT));
            });
        }
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM login_sessions", Long.class)).isEqualTo(2);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM refresh_tokens", Long.class)).isEqualTo(2);
    }

    private static LoginSession migrated(UUID userId, String previousToken, String token) {
        LoginSession session = LoginSession.of(userId, userId, null, previousToken, EXPIRES_AT);
        session.rotate(token, EXPIRES_AT, ROTATED_AT);
        return session;
    }

    /** 앱과 같은 이름 규칙과 {@code ddl-auto: validate} 로 연다. 테이블이 엔티티와 다르면 여기서 실패한다. */
    private static SessionFactory validatedSessionFactory() {
        return new Configuration()
                .addAnnotatedClass(LoginSession.class)
                .setPhysicalNamingStrategy(new PhysicalNamingStrategySnakeCaseImpl())
                .setProperty("hibernate.connection.url", MYSQL.getJdbcUrl())
                .setProperty("hibernate.connection.username", MYSQL.getUsername())
                .setProperty("hibernate.connection.password", MYSQL.getPassword())
                .setProperty("hibernate.hbm2ddl.auto", "validate")
                .buildSessionFactory();
    }
}
