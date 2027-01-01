package travel_agency.pick_trip.domain.dami;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Stream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.mysql.MySQLContainer;
import tools.jackson.databind.ObjectMapper;
import travel_agency.pick_trip.domain.dami.entity.AiReport;
import travel_agency.pick_trip.domain.dami.entity.AiReportReason;
import travel_agency.pick_trip.domain.dami.entity.AiReportTarget;
import travel_agency.pick_trip.domain.dami.repository.AiReportRepository;
import travel_agency.pick_trip.domain.dami.service.DamiUsageLimiter;
import travel_agency.pick_trip.gloal.jwt.JwtUserInfo;
import travel_agency.pick_trip.gloal.jwt.JwtUtil;
import travel_agency.pick_trip.gloal.scheduler.AiReportPurgeScheduler;

/** 신고 접수부터 저장·로그·삭제까지를 보안 필터와 실제 MySQL 로 확인한다. */
@DisplayName("AI 답변 신고")
@SpringBootTest
@AutoConfigureMockMvc
@Testcontainers
@ExtendWith(OutputCaptureExtension.class)
class AiReportFlowTest {

    private static final String SECRET = "비밀본문-010-1234-5678";

    @Container
    @ServiceConnection
    static final MySQLContainer MYSQL = new MySQLContainer("mysql:8.4");

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private AiReportRepository repository;
    @Autowired private AiReportPurgeScheduler scheduler;
    @Autowired private DamiUsageLimiter damiUsageLimiter;
    @Autowired private JwtUtil jwtUtil;
    @Autowired private JdbcTemplate jdbc;

    // 하루 집계는 테스트 사이에 남으므로 테스트마다 다른 기기로 보낸다.
    private final String deviceId = UUID.randomUUID().toString();

    @BeforeEach
    void clear() {
        repository.deleteAll();
    }

    private static Map<String, Object> valid() {
        Map<String, Object> body = new HashMap<>();
        body.put("target", "DAMI_REPLY");
        body.put("reason", "INACCURATE");
        body.put("content", "하동은 바다 마을이에요 😀");
        return body;
    }

    private static Map<String, Object> with(String field, Object value) {
        Map<String, Object> body = valid();
        body.put(field, value);
        return body;
    }

    private ResultActions send(Object body, String device, String token) throws Exception {
        var request = post("/api/v1/dami/reports").contentType(MediaType.APPLICATION_JSON)
                .content(body instanceof String raw ? raw : objectMapper.writeValueAsString(body));
        if (device != null) {
            request.header("X-Device-Id", device);
        }
        if (token != null) {
            request.header(HttpHeaders.AUTHORIZATION, "Bearer " + token);
        }
        return mockMvc.perform(request);
    }

    @Test
    @DisplayName("로그인하지 않아도, 기기 번호가 없어도 본문 없는 204로 받고 그대로 저장한다.")
    void guestReportIsSaved() throws Exception {
        // given
        Map<String, Object> body = with("question", "하동은 어떤 곳이야?");
        body.put("detail", "산골 마을이에요");

        // when
        send(body, null, null).andExpect(status().isNoContent()).andExpect(content().string(""));

        // then
        assertThat(repository.findAll()).singleElement().satisfies(report -> {
            assertThat(report.getTarget()).isEqualTo(AiReportTarget.DAMI_REPLY);
            assertThat(report.getReason()).isEqualTo(AiReportReason.INACCURATE);
            assertThat(report.getContent()).isEqualTo("하동은 바다 마을이에요 😀");
            assertThat(report.getQuestion()).isEqualTo("하동은 어떤 곳이야?");
            assertThat(report.getDetail()).isEqualTo("산골 마을이에요");
            assertThat(report.getCreatedAt()).isNotNull();
        });
    }

    @Test
    @DisplayName("로그인한 사용자의 신고도 204로 받고, 사용자·기기·IP는 저장하지도 로그에 남기지도 않는다.")
    void loggedInReportKeepsNoReporter(CapturedOutput output) throws Exception {
        // given
        UUID uid = UUID.randomUUID();
        String token = jwtUtil.generateAccessToken(
                new JwtUserInfo(uid, "별명", "someone@example.com", "USER"), UUID.randomUUID());

        // when
        send(with("target", "ITINERARY"), deviceId, token).andExpect(status().isNoContent());

        // then
        Map<String, Object> row = jdbc.queryForMap("SELECT * FROM ai_reports");
        assertThat(row).containsOnlyKeys("id", "target", "reason", "content", "question", "detail", "created_at");
        assertThat(row.values().toString()).doesNotContain(uid.toString(), deviceId, "127.0.0.1");
        assertThat(output).doesNotContain(uid.toString(), deviceId);
    }

    @Test
    @DisplayName("빈 질문과 설명은 null로 저장한다.")
    void blankOptionalFieldsBecomeNull() throws Exception {
        // given
        Map<String, Object> body = with("question", "");
        body.put("detail", "  ");

        // when
        send(body, deviceId, null).andExpect(status().isNoContent());

        // then
        assertThat(repository.findAll()).singleElement().satisfies(report -> {
            assertThat(report.getQuestion()).isNull();
            assertThat(report.getDetail()).isNull();
        });
    }

    @Test
    @DisplayName("허용하는 가장 긴 값은 받는다.")
    void acceptsLongestValues() throws Exception {
        Map<String, Object> body = with("content", "가".repeat(4000));
        body.put("question", "나".repeat(500));
        body.put("detail", "다".repeat(300));

        send(body, deviceId, null).andExpect(status().isNoContent());
    }

    static Stream<Arguments> invalidBodies() {
        return Stream.of(
                Arguments.of("target 없음", with("target", null)),
                Arguments.of("모르는 target", with("target", SECRET)),
                Arguments.of("reason 없음", with("reason", null)),
                Arguments.of("모르는 reason", with("reason", SECRET)),
                Arguments.of("content 없음", with("content", null)),
                Arguments.of("content 공백", with("content", " \n ")),
                Arguments.of("content 4001자", with("content", SECRET + "가".repeat(4001 - SECRET.length()))),
                Arguments.of("question 501자", with("question", SECRET + "가".repeat(501 - SECRET.length()))),
                Arguments.of("detail 301자", with("detail", SECRET + "가".repeat(301 - SECRET.length()))),
                Arguments.of("깨진 JSON", "{\"target\":\"DAMI_REPLY\",\"content\":\"" + SECRET));
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("invalidBodies")
    @DisplayName("잘못된 요청은 400이고, 저장하지 않으며 거절한 값을 로그에 남기지 않는다.")
    void rejectsInvalidBody(String name, Object body, CapturedOutput output) throws Exception {
        send(body, deviceId, null).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"))
                .andExpect(jsonPath("$.message").isNotEmpty())
                .andExpect(jsonPath("$.traceId").isNotEmpty());

        assertThat(repository.count()).isZero();
        assertThat(output).contains("VALIDATION_FAILED").doesNotContain(SECRET);
    }

    @Test
    @DisplayName("21번째 신고는 429이고, 검증에 실패한 요청은 세지 않으며, 담이 대화 한도와 섞이지 않는다.")
    void limitsReportsPerDevice() throws Exception {
        // given: 검증 실패 20번은 세지 않는다
        for (int i = 0; i < 20; i++) {
            send(with("content", ""), deviceId, null).andExpect(status().isBadRequest());
        }
        for (int i = 0; i < 20; i++) {
            send(valid(), deviceId, null).andExpect(status().isNoContent());
        }

        // when
        ResultActions result = send(valid(), deviceId, null);

        // then
        result.andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.code").value("AI_REPORT_RATE_LIMITED"))
                .andExpect(jsonPath("$.message").isNotEmpty())
                .andExpect(jsonPath("$.traceId").isNotEmpty());
        assertThat(repository.count()).isEqualTo(20);
        assertThatCode(() -> damiUsageLimiter.acquire("d:" + deviceId)).doesNotThrowAnyException();
    }

    @Test
    @DisplayName("접수 로그에는 대상과 이유만 남는다.")
    void logsOnlyTargetAndReason(CapturedOutput output) throws Exception {
        // given
        Map<String, Object> body = with("content", SECRET);
        body.put("question", SECRET);
        body.put("detail", SECRET);

        // when
        send(body, deviceId, null).andExpect(status().isNoContent());

        // then
        assertThat(output).contains("target: DAMI_REPLY, reason: INACCURATE").doesNotContain(SECRET);
    }

    @Test
    @DisplayName("저장에 실패해 500이 나가도 본문은 로그에 남지 않는다.")
    void failedSaveDoesNotLogBody(CapturedOutput output) throws Exception {
        // given
        Map<String, Object> body = with("content", SECRET);
        body.put("question", SECRET);
        body.put("detail", SECRET);
        jdbc.execute("RENAME TABLE ai_reports TO ai_reports_away");

        // when
        try {
            send(body, deviceId, null).andExpect(status().isInternalServerError());
        } finally {
            jdbc.execute("RENAME TABLE ai_reports_away TO ai_reports");
        }

        // then
        assertThat(output).contains("INTERNAL_SERVER_ERROR").doesNotContain(SECRET);
    }

    @Test
    @DisplayName("정기 삭제는 접수한 지 1년이 지난 신고만 지운다.")
    void purgesOnlyReportsOlderThanOneYear() {
        // given
        LocalDateTime yearAgo = LocalDateTime.now(ZoneId.of("Asia/Seoul")).minusYears(1);
        save("지남", yearAgo.minusSeconds(1));
        save("남음", yearAgo.plusMinutes(1));
        save("최근", yearAgo.plusYears(1));

        // when
        scheduler.purgeExpiredReports();

        // then
        List<String> remaining = repository.findAll().stream().map(AiReport::getContent).toList();
        assertThat(remaining).containsExactlyInAnyOrder("남음", "최근");
    }

    private void save(String content, LocalDateTime createdAt) {
        repository.save(AiReport.of(
                AiReportTarget.DAMI_REPLY, AiReportReason.OTHER, content, null, null, createdAt));
    }
}
