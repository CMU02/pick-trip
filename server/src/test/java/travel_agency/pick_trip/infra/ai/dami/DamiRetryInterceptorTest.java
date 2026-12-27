package travel_agency.pick_trip.infra.ai.dami;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.anthropic.errors.AnthropicIoException;
import com.anthropic.errors.RateLimitException;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.RequestBody;
import okhttp3.Response;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.ai.tool.annotation.Tool;

/** 실제 HTTP 로 확인한다. 시도 횟수와 시간 상한은 OkHttp 와 SDK 가 함께 만드는 동작이라 대역으로는 보이지 않는다. */
@DisplayName("담이 모델 요청 재시도")
class DamiRetryInterceptorTest {

    private static final Duration SHORT_WAIT = Duration.ofMillis(20);

    @FunctionalInterface
    private interface Reply {
        void send(HttpExchange exchange) throws IOException;
    }

    private final List<String> sent = new CopyOnWriteArrayList<>();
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
            sent.add(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            replies[Math.min(sent.size(), replies.length) - 1].send(exchange);
        });
    }

    private static Reply reply(int status, String body, String... header) {
        return exchange -> {
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            if (header.length == 2) {
                exchange.getResponseHeaders().add(header[0], header[1]);
            }
            byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(status, bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        };
    }

    private static final Reply DROP_CONNECTION = HttpExchange::close;

    private static final Reply NO_RESPONSE = exchange -> {};

    private static final Reply RATE_LIMITED = reply(429, """
            {"type":"error","error":{"type":"rate_limit_error","message":"concurrent"}}""");

    private static Reply message(String content, String stopReason) {
        return reply(200, """
                {"id":"msg_1","type":"message","role":"assistant","model":"claude-haiku-5-5",
                 "content":[%s],"stop_reason":"%s","stop_sequence":null,
                 "usage":{"input_tokens":1,"output_tokens":1}}""".formatted(content, stopReason));
    }

    private static final Reply ANSWER = message("{\"type\":\"text\",\"text\":\"ok\"}", "end_turn");

    private String url() {
        return "http://127.0.0.1:" + server.getAddress().getPort();
    }

    /** 대기만 짧게 한 인터셉터로 한 번 보낸다. */
    private int post(Duration retryWithin) throws IOException {
        var client = new OkHttpClient.Builder()
                .addInterceptor(new DamiRetryInterceptor(retryWithin, SHORT_WAIT)).build();
        try (Response response = client.newCall(new Request.Builder().url(url())
                .post(RequestBody.create("질문", null)).build()).execute()) {
            assertThat(response.body().string()).isNotNull();
            return response.code();
        }
    }

    private DamiProperties props(Duration timeout) {
        return new DamiProperties(url(), "sk-ant-test", "", "claude-haiku-5-5", 100, timeout,
                Duration.ofSeconds(45), 1, 1, 1, 1, true, null);
    }

    @ParameterizedTest(name = "{0}")
    @ValueSource(ints = {408, 409, 429, 500, 503, 529})
    @DisplayName("일시적인 실패는 같은 내용으로 다시 보낸다.")
    void retriesTemporaryFailure(int status) throws IOException {
        // given
        replyWith(reply(status, "{}"), ANSWER);

        // when
        int result = post(Duration.ofSeconds(10));

        // then
        assertThat(result).isEqualTo(200);
        assertThat(sent).containsExactly("질문", "질문");
    }

    @ParameterizedTest(name = "{0}")
    @ValueSource(ints = {400, 401, 403, 404, 413})
    @DisplayName("다시 보내도 같은 실패는 한 번만 보낸다.")
    void doesNotRetryPermanentFailure(int status) throws IOException {
        // given
        replyWith(reply(status, "{}"), ANSWER);

        // when
        int result = post(Duration.ofSeconds(10));

        // then
        assertThat(result).isEqualTo(status);
        assertThat(sent).hasSize(1);
    }

    @Test
    @DisplayName("연결이 끊기면 다시 보낸다.")
    void retriesDroppedConnection() throws IOException {
        // given
        replyWith(DROP_CONNECTION, ANSWER);

        // when
        int result = post(Duration.ofSeconds(10));

        // then
        assertThat(result).isEqualTo(200);
        assertThat(sent).hasSize(2);
    }

    @ParameterizedTest(name = "상태 {0}, x-should-retry {1} → 요청 {2}번")
    @CsvSource({"500, false, 1", "400, true, 2"})
    @DisplayName("x-should-retry 헤더가 있으면 상태 코드보다 먼저 따른다.")
    void followsShouldRetryHeader(int status, String shouldRetry, int requests) throws IOException {
        // given
        replyWith(reply(status, "{}", "x-should-retry", shouldRetry), ANSWER);

        // when
        post(Duration.ofSeconds(10));

        // then
        assertThat(sent).hasSize(requests);
    }

    @Test
    @DisplayName("월 사용 한도에 걸린 429는 풀릴 때까지 계속 실패하므로 다시 보내지 않는다.")
    void doesNotRetrySpendLimit() throws IOException {
        // given
        replyWith(reply(429, """
                {"type":"error","error":{"type":"rate_limit_error","message":"limit",
                 "details":{"error_code":"enforced_spend_limit_reached"}}}"""), ANSWER);

        // when
        int result = post(Duration.ofSeconds(10));

        // then
        assertThat(result).isEqualTo(429);
        assertThat(sent).hasSize(1);
    }

    @ParameterizedTest(name = "{0} 여덟 번 → 마지막 상태 {1}")
    @CsvSource({"429, 200", "503, 503"})
    @DisplayName("429는 같은 간격으로 계속 다시 보내고, 서버 장애는 간격을 두 배씩 늘리다 시간이 지나면 멈춘다.")
    void keepsShortIntervalOnlyForRateLimit(int status, int expected) throws IOException {
        // given: 20ms 간격이면 여덟 번이 금방 끝나고, 두 배씩 늘리면 5초가 넘어 3초 안에 마치지 못한다.
        Reply failure = reply(status, "{}");
        replyWith(failure, failure, failure, failure, failure, failure, failure, failure, ANSWER);

        // when
        int result = post(Duration.ofSeconds(3));

        // then
        assertThat(result).isEqualTo(expected);
    }

    @ParameterizedTest(name = "retry-after {0}초 → 요청 {1}번")
    @CsvSource({"1, 2", "60, 1"})
    @DisplayName("retry-after 만큼 기다리고, 그동안 다시 보낼 시간이 지나면 바로 실패를 넘긴다.")
    void followsRetryAfterWithinLimit(String retryAfter, int requests) throws IOException {
        // given
        replyWith(reply(429, "{}", "retry-after", retryAfter), ANSWER);
        long start = System.nanoTime();

        // when
        post(Duration.ofSeconds(3));

        // then
        Duration took = Duration.ofNanos(System.nanoTime() - start);
        assertThat(sent).hasSize(requests);
        if (requests == 2) {
            assertThat(took).isGreaterThanOrEqualTo(Duration.ofSeconds(1));
        } else {
            assertThat(took).isLessThan(Duration.ofSeconds(3));
        }
    }

    @Test
    @DisplayName("늦게 실패한 요청은 남은 시간에 끝나기 어려우므로 다시 보내지 않는다.")
    void doesNotRetryLateFailure() throws IOException {
        // given
        replyWith(exchange -> {
            try {
                Thread.sleep(300);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
            RATE_LIMITED.send(exchange);
        }, ANSWER);

        // when
        int result = post(Duration.ofMillis(200));

        // then
        assertThat(result).isEqualTo(429);
        assertThat(sent).hasSize(1);
    }

    @Test
    @DisplayName("담이 ChatClient 는 도구를 쓴 뒤 한도에 걸려도 도구를 되풀이하지 않고 답한다.")
    void chatClientRetriesOnlyFailedRequest() {
        // given: 도구 호출 → 429 → 답
        replyWith(message("{\"type\":\"tool_use\",\"id\":\"toolu_1\",\"name\":\"count\",\"input\":{}}", "tool_use"),
                RATE_LIMITED, ANSWER);
        var tool = new CountTool();

        // when
        String answer = new DamiAiConfig().damiChatClient(props(Duration.ofSeconds(20)))
                .prompt().user("q").tools(tool).call().content();

        // then
        assertThat(answer).isEqualTo("ok");
        assertThat(tool.calls).hasValue(1);
        assertThat(sent).hasSize(3);
        assertThat(sent.get(2)).isEqualTo(sent.get(1));
    }

    static class CountTool {
        final AtomicInteger calls = new AtomicInteger();

        @Tool
        String count() {
            calls.incrementAndGet();
            return "1";
        }
    }

    @Test
    @DisplayName("다시 보낼 시간이 없으면 429를 그대로 던진다.")
    void chatClientFailsFastWithoutTime() {
        // given: 상한 1초의 절반 안에는 첫 대기(1초)를 마칠 수 없다.
        replyWith(RATE_LIMITED);
        var client = new DamiAiConfig().damiChatClient(props(Duration.ofSeconds(1)));

        // when & then
        assertThatThrownBy(() -> client.prompt().user("q").call().content()).isInstanceOf(RateLimitException.class);
        assertThat(sent).hasSize(1);
    }

    @Test
    @DisplayName("제한 시간을 넘긴 요청은 다시 보내지 않는다.")
    void chatClientDoesNotRetryTimeout() {
        // given
        replyWith(NO_RESPONSE);
        var client = new DamiAiConfig().damiChatClient(props(Duration.ofSeconds(1)));
        long start = System.nanoTime();

        // when & then
        assertThatThrownBy(() -> client.prompt().user("q").call().content()).isInstanceOf(AnthropicIoException.class);
        assertThat(Duration.ofNanos(System.nanoTime() - start)).isLessThan(Duration.ofSeconds(3));
        assertThat(sent).hasSize(1);
    }

    @Test
    @DisplayName("다시 보낸 요청도 처음부터 잰 제한 시간 안에서 끊긴다.")
    void chatClientTimeoutCoversRetries() {
        // given: 1초쯤 기다렸다 다시 보낸 요청이 답하지 않는다.
        replyWith(RATE_LIMITED, NO_RESPONSE);
        var client = new DamiAiConfig().damiChatClient(props(Duration.ofSeconds(4)));
        long start = System.nanoTime();

        // when & then
        assertThatThrownBy(() -> client.prompt().user("q").call().content()).isInstanceOf(AnthropicIoException.class);
        assertThat(Duration.ofNanos(System.nanoTime() - start))
                .isBetween(Duration.ofMillis(3500), Duration.ofMillis(4900));
        assertThat(sent).hasSize(2);
    }
}
