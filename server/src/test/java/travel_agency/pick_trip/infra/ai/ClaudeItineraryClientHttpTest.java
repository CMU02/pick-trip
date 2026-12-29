package travel_agency.pick_trip.infra.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowableOfType;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.LocalDate;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.ai.model.anthropic.autoconfigure.AnthropicChatAutoConfiguration;
import org.springframework.ai.model.chat.client.autoconfigure.ChatClientAutoConfiguration;
import org.springframework.ai.model.tool.autoconfigure.ToolCallingAutoConfiguration;
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.env.YamlPropertySourceLoader;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.core.io.FileSystemResource;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import travel_agency.pick_trip.gloal.error.ErrorCode;
import travel_agency.pick_trip.gloal.error.exception.PickTripException;
import travel_agency.pick_trip.infra.ai.dto.AiItineraryRequest;
import travel_agency.pick_trip.infra.ai.dto.AiPlace;

/**
 * 일정 생성 호출의 제한 시간·시도 횟수·요청 본문을 가짜 Anthropic 서버로 확인한다.
 * SDK 재시도를 끈 설정까지 함께 보려고 테스트용이 아니라 실제 application.yaml 을 읽는다.
 */
@DisplayName("ClaudeItineraryClient HTTP 호출")
class ClaudeItineraryClientHttpTest {

    /** 앱이 일정 생성을 기다리는 시간(app/services/itineraryService.ts). */
    private static final Duration APP_TIMEOUT = Duration.ofSeconds(120);

    private static final JsonMapper JSON = JsonMapper.shared();

    @Configuration
    @EnableConfigurationProperties(ItineraryAiProperties.class)
    @Import(ClaudeItineraryClient.class)
    static class Wiring {}

    @FunctionalInterface
    private interface Reply {
        void send(HttpExchange exchange) throws IOException;
    }

    private record Sent(String body, long timeoutSeconds) {}

    private final List<Sent> sent = new CopyOnWriteArrayList<>();
    private ExecutorService executor;
    private HttpServer server;

    @BeforeEach
    void startServer() throws IOException {
        executor = Executors.newCachedThreadPool();
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.setExecutor(executor);
        server.start();
    }

    @AfterEach
    void stopServer() {
        server.stop(0);
        executor.shutdownNow();
    }

    /** n번째 요청에 n번째 답을 보낸다. 답보다 요청이 많으면 마지막 답을 되풀이한다. */
    private void replyWith(Reply... replies) {
        server.createContext("/", exchange -> {
            String body = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
            sent.add(new Sent(body, Long.parseLong(exchange.getRequestHeaders().getFirst("X-Stainless-Timeout"))));
            replies[Math.min(sent.size(), replies.length) - 1].send(exchange);
        });
    }

    private static final Reply NO_RESPONSE = exchange -> {};

    private static final Reply DROP_CONNECTION = HttpExchange::close;

    private static final Reply SUCCESS = exchange -> {
        byte[] body = """
                {"id":"msg_1","type":"message","role":"assistant","model":"claude-test-model",
                 "content":[{"type":"text","text":%s}],"stop_reason":"end_turn","stop_sequence":null,
                 "usage":{"input_tokens":1,"output_tokens":1}}"""
                .formatted(JSON.writeValueAsString("""
                        {"title":"하동","days":[{"dayIndex":1,"items":[{"contentId":"c1","order":1,"reason":"좋습니다."}]}]}"""))
                .getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().add("Content-Type", "application/json");
        exchange.sendResponseHeaders(200, body.length);
        exchange.getResponseBody().write(body);
        exchange.close();
    };

    private static Reply status(int status, String... header) {
        return exchange -> {
            if (header.length == 2) {
                exchange.getResponseHeaders().add(header[0], header[1]);
            }
            exchange.sendResponseHeaders(status, -1);
            exchange.close();
        };
    }

    private ApplicationContextRunner runner(String... overrides) {
        return new ApplicationContextRunner()
                .withInitializer(context -> {
                    try {
                        new YamlPropertySourceLoader()
                                .load("main", new FileSystemResource("src/main/resources/application.yaml"))
                                .forEach(context.getEnvironment().getPropertySources()::addLast);
                    } catch (IOException e) {
                        throw new UncheckedIOException(e);
                    }
                })
                .withConfiguration(AutoConfigurations.of(ToolCallingAutoConfiguration.class,
                        AnthropicChatAutoConfiguration.class, ChatClientAutoConfiguration.class))
                .withUserConfiguration(Wiring.class)
                .withPropertyValues(
                        "spring.ai.anthropic.api-key=dummy-key",
                        "spring.ai.anthropic.base-url=http://127.0.0.1:" + server.getAddress().getPort(),
                        // 개발자 환경변수가 결과를 바꾸지 않게 비운다.
                        "pick-trip.itinerary-ai.effort=")
                .withPropertyValues(overrides);
    }

    private static AiItineraryRequest request() {
        return new AiItineraryRequest("하동", LocalDate.of(2026, 7, 1), 1, List.of(),
                List.of(new AiPlace("c1", "쌍계사", "12", null, null, null, null, null, null, null, null)), List.of());
    }

    /** 성공하면 null, 실패하면 오류 코드를 돌려준다. */
    private ErrorCode generate(String... overrides) {
        ErrorCode[] result = new ErrorCode[1];
        runner(overrides).run(context -> {
            ClaudeItineraryClient client = context.getBean(ClaudeItineraryClient.class);
            PickTripException failure =
                    catchThrowableOfType(PickTripException.class, () -> client.generate(request()));
            result[0] = failure == null ? null : failure.getErrorCode();
        });
        return result[0];
    }

    @Test
    @DisplayName("설정한 전체 상한이 요청에 걸리고 앱의 제한 시간보다 짧다")
    void configuredTimeoutIsAppliedAndShorterThanApp() {
        // given
        replyWith(SUCCESS);

        // when & then
        runner().run(context -> {
            Duration timeout = context.getBean(ItineraryAiProperties.class).timeout();
            context.getBean(ClaudeItineraryClient.class).generate(request());

            assertThat(timeout).isLessThan(APP_TIMEOUT);
            // 헤더는 남은 시간을 초 단위로 내림한 값이다.
            assertThat(sent).singleElement().satisfies(request ->
                    assertThat(request.timeoutSeconds()).isBetween(timeout.toSeconds() - 2, timeout.toSeconds()));
        });
    }

    @Test
    @DisplayName("응답이 없으면 한 번만 부르고 ITINERARY_GENERATION_TIMEOUT 으로 바꾼다")
    void timeoutIsNotRetried() {
        // given
        replyWith(NO_RESPONSE);

        // when
        ErrorCode errorCode = generate(
                "pick-trip.itinerary-ai.timeout=1s", "pick-trip.itinerary-ai.retry-within=900ms");

        // then
        assertThat(errorCode).isEqualTo(ErrorCode.ITINERARY_GENERATION_TIMEOUT);
        assertThat(sent).hasSize(1);
    }

    @ParameterizedTest(name = "조금씩 보내기={0}")
    @ValueSource(booleans = {false, true})
    @DisplayName("헤더만 오고 본문이 제한 시간 안에 끝나지 않아도 한 번만 부르고 ITINERARY_GENERATION_TIMEOUT 으로 바꾼다")
    void slowBodyIsTimeout(boolean trickle) {
        // given: 본문이 멈추거나, 읽기 시간 제한에는 걸리지 않게 100ms 마다 1바이트씩 온다.
        replyWith(exchange -> {
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, 1000);
            exchange.getResponseBody().write('{');
            exchange.getResponseBody().flush();
            try {
                for (int i = 0; trickle && i < 50; i++) {
                    Thread.sleep(100);
                    exchange.getResponseBody().write(' ');
                    exchange.getResponseBody().flush();
                }
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
        });

        // when
        long startNanos = System.nanoTime();
        ErrorCode errorCode = generate(
                "pick-trip.itinerary-ai.timeout=1s", "pick-trip.itinerary-ai.retry-within=900ms");
        Duration elapsed = Duration.ofNanos(System.nanoTime() - startNanos);

        // then
        assertThat(errorCode).isEqualTo(ErrorCode.ITINERARY_GENERATION_TIMEOUT);
        assertThat(sent).hasSize(1);
        assertThat(elapsed).isLessThan(Duration.ofSeconds(4));
    }

    @Test
    @DisplayName("빠른 실패 뒤의 재시도는 남은 시간만 쓰므로 전체 시간이 상한을 넘지 않는다")
    void retryUsesOnlyRemainingTime() {
        // given
        replyWith(status(529), NO_RESPONSE);

        // when
        long startNanos = System.nanoTime();
        ErrorCode errorCode = generate(
                "pick-trip.itinerary-ai.timeout=4s", "pick-trip.itinerary-ai.retry-within=3s");
        Duration elapsed = Duration.ofNanos(System.nanoTime() - startNanos);

        // then: 재시도가 4초를 새로 받으면 대기 1초를 더해 5초를 넘는다. 여유는 컨텍스트를 띄우는 시간이다.
        assertThat(errorCode).isEqualTo(ErrorCode.ITINERARY_GENERATION_TIMEOUT);
        assertThat(sent).hasSize(2);
        assertThat(sent.get(1).timeoutSeconds()).isLessThan(sent.get(0).timeoutSeconds());
        assertThat(elapsed).isLessThan(Duration.ofSeconds(8));
    }

    @Test
    @DisplayName("과부하가 이어지면 설정한 횟수만 다시 부르고 ITINERARY_PROVIDER_FAILED 로 바꾼다")
    void overloadedIsRetriedUpToMaxRetries() {
        // given
        replyWith(status(529));

        // when
        ErrorCode errorCode = generate("pick-trip.itinerary-ai.max-retries=1");

        // then
        assertThat(errorCode).isEqualTo(ErrorCode.ITINERARY_PROVIDER_FAILED);
        assertThat(sent).hasSize(2);
    }

    @Test
    @DisplayName("연결이 바로 끊기면 다시 불러 성공한 결과를 돌려준다")
    void droppedConnectionIsRetried() {
        // given
        replyWith(DROP_CONNECTION, SUCCESS);

        // when
        ErrorCode errorCode = generate();

        // then
        assertThat(errorCode).isNull();
        assertThat(sent).hasSize(2);
    }

    @ParameterizedTest(name = "{0} {1}: {2}")
    @CsvSource({
            "400, X-None, none",
            "429, Retry-After, 60",
            "529, X-Should-Retry, false",
    })
    @DisplayName("다시 불러도 소용없거나 오래 기다려야 하는 실패는 바로 ITINERARY_PROVIDER_FAILED 로 바꾼다")
    void hopelessFailureIsNotRetried(int status, String header, String value) {
        // given
        replyWith(status(status, header, value));

        // when
        ErrorCode errorCode = generate();

        // then
        assertThat(errorCode).isEqualTo(ErrorCode.ITINERARY_PROVIDER_FAILED);
        assertThat(sent).hasSize(1);
    }

    @Test
    @DisplayName("재시도 가능 시간이 지난 뒤의 실패는 다시 부르지 않는다")
    void lateFailureIsNotRetried() {
        // given
        replyWith(exchange -> {
            try {
                Thread.sleep(700);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
            status(529).send(exchange);
        });

        // when: 700ms 뒤 실패에 대기 1초를 더하면 1.5초를 넘는다.
        ErrorCode errorCode = generate("pick-trip.itinerary-ai.retry-within=1500ms");

        // then
        assertThat(errorCode).isEqualTo(ErrorCode.ITINERARY_PROVIDER_FAILED);
        assertThat(sent).hasSize(1);
    }

    @Test
    @DisplayName("effort 를 설정하면 output_config 에 구조화 출력 스키마와 함께 나간다")
    void effortIsSentWithSchema() {
        // given
        replyWith(SUCCESS);

        // when
        ErrorCode errorCode = generate("pick-trip.itinerary-ai.effort=low");

        // then
        assertThat(errorCode).isNull();
        JsonNode outputConfig = JSON.readTree(sent.getFirst().body()).get("output_config");
        assertThat(outputConfig.get("effort").asString()).isEqualTo("low");
        assertThat(outputConfig.at("/format/type").asString()).isEqualTo("json_schema");
        assertThat(outputConfig.at("/format/schema/properties/days/type").asString()).isEqualTo("array");
    }

    @Test
    @DisplayName("effort 가 비어 있으면 스키마만 나간다")
    void blankEffortIsNotSent() {
        // given
        replyWith(SUCCESS);

        // when
        generate();

        // then
        JsonNode outputConfig = JSON.readTree(sent.getFirst().body()).get("output_config");
        assertThat(outputConfig.has("format")).isTrue();
        assertThat(outputConfig.has("effort")).isFalse();
    }

    @ParameterizedTest
    @CsvSource({
            "90s, 15s, lwo",
            "90s, 90s, ''",
            "90s, -1s, ''",
            "0s, -1s, ''",
            "-1s, -2s, ''",
            // 단위를 빠뜨리면 90ms 로 읽힌다.
            "90, 15ms, ''",
    })
    @DisplayName("잘못된 제한 시간·재시도 시간·effort 는 부팅에서 막는다")
    void invalidSettingFailsStartup(String timeout, String retryWithin, String effort) {
        runner("pick-trip.itinerary-ai.timeout=" + timeout,
                "pick-trip.itinerary-ai.retry-within=" + retryWithin,
                "pick-trip.itinerary-ai.effort=" + effort)
                .run(context -> assertThat(context).hasFailed());
    }
}
