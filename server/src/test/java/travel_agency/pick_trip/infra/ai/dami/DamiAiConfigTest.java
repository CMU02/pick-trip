package travel_agency.pick_trip.infra.ai.dami;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.BDDMockito.given;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;

import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.ai.chat.messages.AssistantMessage;
import org.springframework.ai.chat.model.ChatModel;
import org.springframework.ai.chat.model.ChatResponse;
import org.springframework.ai.chat.model.Generation;
import org.springframework.ai.chat.prompt.Prompt;
import org.springframework.ai.model.tool.ToolCallingChatOptions;
import org.springframework.ai.support.ToolCallbacks;
import org.springframework.ai.tool.definition.ToolDefinition;
import org.springframework.ai.tool.execution.ToolExecutionException;
import travel_agency.pick_trip.domain.dami.service.DamiToolLimitExceededException;
import travel_agency.pick_trip.domain.dami.service.DamiTools;
import travel_agency.pick_trip.domain.dami.service.DamiTurnTimeoutException;

class DamiAiConfigTest {

    private static DamiProperties props(String apiKey, String gatewayToken) {
        return new DamiProperties("http://localhost", apiKey, gatewayToken, "claude-haiku-5-5", 8000,
                Duration.ofSeconds(20), Duration.ofSeconds(45), 20, 60, 2000, 1000, true);
    }

    @Test
    void damiChatClient_buildsWithGatewayToken() {
        assertThat(new DamiAiConfig().damiChatClient(props("dummy-key", "dummy-token"))).isNotNull();
    }

    @Test
    void damiChatClient_buildsWithBlankKeyAndToken() {
        // 키 없는 로컬 부팅이 빈 생성에서 깨지지 않아야 한다.
        assertThat(new DamiAiConfig().damiChatClient(props("", ""))).isNotNull();
    }

    @Test
    @DisplayName("담이 요청은 API 키를 Authorization 대신 x-api-key 로 보내고 게이트웨이 토큰 헤더는 그대로 둔다.")
    void damiChatClientSendsApiKeyAsXApiKeyHeader() throws Exception {
        // given: Cloudflare AI Gateway 자리에 요청 헤더만 기록하는 가짜 Anthropic 서버를 띄운다.
        Map<String, String> headers = new ConcurrentHashMap<>();
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/", exchange -> {
            exchange.getRequestHeaders().forEach((name, values) -> headers.put(name.toLowerCase(Locale.ROOT), values.get(0)));
            byte[] body = """
                    {"id":"msg_1","type":"message","role":"assistant","model":"claude-haiku-5-5",
                     "content":[{"type":"text","text":"ok"}],"stop_reason":"end_turn","stop_sequence":null,
                     "usage":{"input_tokens":1,"output_tokens":1}}""".getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, body.length);
            exchange.getResponseBody().write(body);
            exchange.close();
        });
        server.start();
        var properties = new DamiProperties("http://127.0.0.1:" + server.getAddress().getPort(), "sk-ant-test",
                "gw-test", "claude-haiku-5-5", 100, Duration.ofSeconds(10), Duration.ofSeconds(20), 1, 1, 1, 1, true);

        // when
        try {
            new DamiAiConfig().damiChatClient(properties).prompt().user("hi").call().content();
        } finally {
            server.stop(0);
        }

        // then: 게이트웨이의 Anthropic 엔드포인트는 Authorization: Bearer 를 제공자 키로 인식하지 않는다.
        assertThat(headers)
                .containsEntry("x-api-key", "sk-ant-test")
                .containsEntry("cf-aig-authorization", "Bearer gw-test")
                .doesNotContainKey("authorization");
    }

    @Test
    void toolCallingManager_rethrowsToolLimitExceeded_outOfToolLoop() {
        // 한도 0: 1·2회째는 안내, 3회째에 예외. 모델에게 돌려주지 않고 호출 밖으로 던져야 루프가 끊긴다.
        var tools = new DamiTools(null, null, null, null, 0);
        var options = ToolCallingChatOptions.builder().toolCallbacks(ToolCallbacks.from(tools)).build();
        var calls = List.of(
                new AssistantMessage.ToolCall("1", "function", "listRegions", "{}"),
                new AssistantMessage.ToolCall("2", "function", "listRegions", "{}"),
                new AssistantMessage.ToolCall("3", "function", "listRegions", "{}"));
        var modelTurn = new ChatResponse(List.of(new Generation(AssistantMessage.builder().toolCalls(calls).build())));

        assertThatThrownBy(() -> DamiAiConfig.toolCallingManager()
                .executeToolCalls(new Prompt("q", options), modelTurn))
                .isInstanceOf(DamiToolLimitExceededException.class);
    }

    @Test
    void chatClient_toolLimitExceeded_escapesCall() {
        // 모델이 한도 안내를 무시하고 도구를 계속 부르는 상황. 실제 ChatClient 의 도구 루프에서 예외가 밖으로 나와야 한다.
        ChatModel model = mock(ChatModel.class);
        given(model.getOptions()).willReturn(ToolCallingChatOptions.builder().build());
        var toolTurn = new ChatResponse(List.of(new Generation(AssistantMessage.builder()
                .toolCalls(List.of(new AssistantMessage.ToolCall("1", "function", "listRegions", "{}"))).build())));
        var finalTurn = new ChatResponse(List.of(new Generation(new AssistantMessage("{\"text\":\"끝\"}"))));
        given(model.call(any(Prompt.class))).willReturn(toolTurn, toolTurn, toolTurn, finalTurn);

        assertThatThrownBy(() -> DamiAiConfig.chatClient(model).prompt().user("q")
                .tools(new DamiTools(null, null, null, null, 0)).call().chatResponse())
                .isInstanceOf(DamiToolLimitExceededException.class);
        verify(model, times(3)).call(any(Prompt.class));
    }

    @Test
    void toolExceptionProcessor_otherFailures_stillReturnedToModel() {
        var definition = ToolDefinition.builder().name("findPlaces").description("d").inputSchema("{}").build();

        assertThat(DamiAiConfig.toolExecutionExceptionProcessor()
                .process(new ToolExecutionException(definition, new IllegalStateException("db down"))))
                .isEqualTo("db down");
        assertThatThrownBy(() -> DamiAiConfig.toolExecutionExceptionProcessor()
                .process(new ToolExecutionException(definition, new DamiToolLimitExceededException())))
                .isInstanceOf(DamiToolLimitExceededException.class);
        assertThatThrownBy(() -> DamiAiConfig.toolExecutionExceptionProcessor()
                .process(new ToolExecutionException(definition, new DamiTurnTimeoutException())))
                .isInstanceOf(DamiTurnTimeoutException.class);
    }
}
