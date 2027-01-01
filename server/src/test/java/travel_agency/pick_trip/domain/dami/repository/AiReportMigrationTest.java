package travel_agency.pick_trip.domain.dami.repository;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import org.flywaydb.core.Flyway;
import org.hibernate.SessionFactory;
import org.hibernate.boot.model.naming.PhysicalNamingStrategySnakeCaseImpl;
import org.hibernate.cfg.Configuration;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.mysql.MySQLContainer;
import travel_agency.pick_trip.domain.dami.entity.AiReport;
import travel_agency.pick_trip.domain.dami.entity.AiReportReason;
import travel_agency.pick_trip.domain.dami.entity.AiReportTarget;

/** V12 를 실제 MySQL 에 적용해 확인한다. 다른 테스트는 엔티티로 스키마를 만들어 마이그레이션 SQL 을 거치지 않는다. */
@DisplayName("V12 ai_reports")
@Testcontainers
class AiReportMigrationTest {

    // DB 기본 문자셋이 utf8mb4 가 아니어도 이모지를 저장할 수 있어야 한다.
    @Container
    static final MySQLContainer MYSQL = new MySQLContainer("mysql:8.4")
            .withCommand("--character-set-server=latin1", "--collation-server=latin1_swedish_ci");

    private static JdbcTemplate jdbc;

    @BeforeAll
    static void migrate() {
        DriverManagerDataSource dataSource =
                new DriverManagerDataSource(MYSQL.getJdbcUrl(), MYSQL.getUsername(), MYSQL.getPassword());
        jdbc = new JdbcTemplate(dataSource);
        Flyway flyway = Flyway.configure()
                .dataSource(dataSource)
                .baselineVersion("11")
                .target("12")
                .load();
        flyway.baseline();
        flyway.migrate();
    }

    @Test
    @DisplayName("엔티티 검증을 통과하고, 가장 긴 이모지 본문도 그대로 저장한다.")
    void matchesEntityAndKeepsEmoji() {
        // given
        LocalDateTime createdAt = LocalDateTime.of(2027, 1, 1, 12, 0);
        String content = "😀".repeat(4000);
        AiReport report = AiReport.of(AiReportTarget.ITINERARY, AiReportReason.DANGEROUS, content,
                "질".repeat(500), "😡".repeat(300), createdAt);

        // when / then
        try (SessionFactory sessionFactory = validatedSessionFactory()) {
            sessionFactory.inTransaction(session -> session.persist(report));
            sessionFactory.inSession(session -> assertThat(session.find(AiReport.class, report.getId()))
                    .usingRecursiveComparison().isEqualTo(report));
        }
    }

    @Test
    @DisplayName("신고한 사람을 알 수 있는 컬럼이 없다.")
    void hasNoReporterColumn() {
        List<String> columns = jdbc.queryForList("""
                SELECT column_name FROM information_schema.columns
                WHERE table_schema = DATABASE() AND table_name = 'ai_reports'""", String.class);

        assertThat(columns).containsExactlyInAnyOrder(
                "id", "target", "reason", "content", "question", "detail", "created_at");
    }

    @Test
    @DisplayName("1년 지난 행을 지울 때 created_at 색인을 탄다.")
    void purgeUsesCreatedAtIndex() {
        // given: 오래된 행은 일부인 평소 상태
        for (int i = 0; i < 400; i++) {
            jdbc.update("INSERT INTO ai_reports (target, reason, content, created_at) VALUES (?, ?, ?, ?)",
                    "DAMI_REPLY", "OTHER", "답", LocalDateTime.of(2026, 1, 1, 0, 0).plusDays(i));
        }
        jdbc.execute("ANALYZE TABLE ai_reports");

        // when
        Map<String, Object> plan = jdbc.queryForMap(
                "EXPLAIN DELETE FROM ai_reports WHERE created_at <= '2026-01-05 00:00:00'");

        // then
        assertThat(plan).containsEntry("key", "idx_ai_reports_created_at").containsEntry("type", "range");
    }

    /** 앱과 같은 이름 규칙과 {@code ddl-auto: validate} 로 연다. 테이블이 엔티티와 다르면 여기서 실패한다. */
    private static SessionFactory validatedSessionFactory() {
        return new Configuration()
                .addAnnotatedClass(AiReport.class)
                .setPhysicalNamingStrategy(new PhysicalNamingStrategySnakeCaseImpl())
                .setProperty("hibernate.connection.url", MYSQL.getJdbcUrl())
                .setProperty("hibernate.connection.username", MYSQL.getUsername())
                .setProperty("hibernate.connection.password", MYSQL.getPassword())
                .setProperty("hibernate.hbm2ddl.auto", "validate")
                .buildSessionFactory();
    }
}
