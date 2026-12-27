package travel_agency.pick_trip.infra.ai.dami;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.BDDMockito.given;
import static org.mockito.Mockito.RETURNS_SELF;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;

import com.anthropic.errors.AnthropicIoException;
import com.sun.net.httpserver.HttpServer;
import java.io.InterruptedIOException;
import java.net.ConnectException;
import java.net.InetSocketAddress;
import java.net.SocketTimeoutException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.LocalDate;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.ArgumentCaptor;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.ai.chat.client.ChatClient.CallResponseSpec;
import org.springframework.ai.chat.client.ChatClient.ChatClientRequestSpec;
import org.springframework.ai.chat.messages.AssistantMessage;
import org.springframework.ai.chat.model.ChatResponse;
import org.springframework.ai.chat.model.Generation;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import travel_agency.pick_trip.domain.dami.closed.DamiClosedDays.PlaceDays;
import travel_agency.pick_trip.domain.dami.closed.DamiClosedDays.Status;
import travel_agency.pick_trip.domain.dami.closed.TripPeriod;
import travel_agency.pick_trip.domain.dami.dto.request.DamiMessageRequest;
import travel_agency.pick_trip.domain.dami.dto.request.DamiTrip;
import travel_agency.pick_trip.domain.dami.dto.response.DamiMood;
import travel_agency.pick_trip.domain.dami.service.DamiToolLimitExceededException;
import travel_agency.pick_trip.domain.dami.service.DamiTools;
import travel_agency.pick_trip.domain.dami.service.DamiTurnTimeoutException;
import travel_agency.pick_trip.gloal.error.ErrorCode;
import travel_agency.pick_trip.infra.ai.dami.DamiAiClient.ClosedInfo;

/** ChatClient 경계를 mock 해 reply() 의 예외 변환을 확인한다. */
@ExtendWith(OutputCaptureExtension.class)
class ClaudeDamiClientReplyTest {

    private final ChatClient chatClient = mock(ChatClient.class);
    private final CallResponseSpec call = mock(CallResponseSpec.class);
    private final ChatClientRequestSpec spec = mock(ChatClientRequestSpec.class, RETURNS_SELF);
    private final ClaudeDamiClient client = new ClaudeDamiClient(chatClient);
    private final DamiTools tools = new DamiTools(null, null, null, null, 6);
    private final DamiMessageRequest request = new DamiMessageRequest("안녕", List.of(),
            new DamiTrip(null, null, null, null, null, null, null), LocalDate.of(2026, 12, 12));

    @BeforeEach
    void setUp() {
        given(chatClient.prompt()).willReturn(spec);
        given(spec.call()).willReturn(call);
    }

    private static ChatResponse response(String text) {
        return new ChatResponse(List.of(new Generation(new AssistantMessage(text))));
    }

    @Test
    void reply_ioTimeout_mapsToTimeout() {
        given(call.chatResponse()).willThrow(new AnthropicIoException("Request failed", new SocketTimeoutException("timeout")));

        assertThatThrownBy(() -> client.reply(request, tools, false, ClosedInfo.none()))
                .extracting("errorCode").isEqualTo(ErrorCode.DAMI_TIMEOUT);
    }

    @Test
    void reply_ioCallTimeoutNested_mapsToTimeout() {
        // OkHttp 전체 호출 타임아웃은 InterruptedIOException 이다.
        var nested = new java.io.IOException("wrapped", new InterruptedIOException("timeout"));
        given(call.chatResponse()).willThrow(new AnthropicIoException("Request failed", nested));

        assertThatThrownBy(() -> client.reply(request, tools, false, ClosedInfo.none()))
                .extracting("errorCode").isEqualTo(ErrorCode.DAMI_TIMEOUT);
    }

    @Test
    void reply_ioConnectionFailure_mapsToProviderFailed() {
        given(call.chatResponse()).willThrow(new AnthropicIoException("Request failed", new ConnectException("refused")));

        assertThatThrownBy(() -> client.reply(request, tools, false, ClosedInfo.none()))
                .extracting("errorCode").isEqualTo(ErrorCode.DAMI_PROVIDER_FAILED);
    }

    @Test
    void reply_toolLimitExceeded_mapsToProviderFailed() {
        given(call.chatResponse()).willThrow(new DamiToolLimitExceededException());

        assertThatThrownBy(() -> client.reply(request, tools, false, ClosedInfo.none()))
                .extracting("errorCode").isEqualTo(ErrorCode.DAMI_PROVIDER_FAILED);
    }

    @Test
    void reply_turnDeadlinePassed_mapsToTimeout() {
        given(call.chatResponse()).willThrow(new DamiTurnTimeoutException());

        assertThatThrownBy(() -> client.reply(request, tools, false, ClosedInfo.none()))
                .extracting("errorCode").isEqualTo(ErrorCode.DAMI_TIMEOUT);
    }

    @Test
    void reply_otherFailure_mapsToProviderFailed() {
        given(call.chatResponse()).willThrow(new IllegalStateException("boom"));

        assertThatThrownBy(() -> client.reply(request, tools, false, ClosedInfo.none()))
                .extracting("errorCode").isEqualTo(ErrorCode.DAMI_PROVIDER_FAILED);
    }

    @Test
    void reply_blankText_mapsToProviderFailed() {
        given(call.chatResponse()).willReturn(response(" "));

        assertThatThrownBy(() -> client.reply(request, tools, false, ClosedInfo.none()))
                .extracting("errorCode").isEqualTo(ErrorCode.DAMI_PROVIDER_FAILED);
    }

    @Test
    void reply_validJson_parsed() {
        given(call.chatResponse()).willReturn(response("{\"text\":\"안녕하세요!\",\"mood\":\"happy\"}"));

        DamiModelReply reply = client.reply(request, tools, false, ClosedInfo.none());

        assertThat(reply.text()).isEqualTo("안녕하세요!");
        assertThat(reply.mood()).isEqualTo(DamiMood.happy);
    }

    @ParameterizedTest
    @ValueSource(strings = {"max_tokens", "refusal"})
    @DisplayName("잘리거나 거절된 응답은 JSON 이 읽히더라도 실패로 끝내고, 종료 사유와 왕복 합계 토큰 수만 로그에 남긴다.")
    void cutOffResponseFailsAndLogsUsageWithoutText(String stopReason, CapturedOutput output) throws Exception {
        // given: 종료 사유 문자열과 토큰 합산은 Spring AI 가 정하므로 가짜 Anthropic 서버로 실제 변환을 거친다.
        AtomicInteger calls = new AtomicInteger();
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/", exchange -> {
            String turn = calls.getAndIncrement() == 0
                    ? """
                      "stop_reason":"tool_use","content":[{"type":"tool_use","id":"t1","name":"getPlaceDetail","input":{"contentId":"1"}}]"""
                    : """
                      "stop_reason":"%s","content":[{"type":"text","text":"{\\"text\\":\\"RAW_REPLY\\"}"}]""".formatted(stopReason);
            byte[] body = """
                    {"id":"msg_1","type":"message","role":"assistant","model":"claude-haiku-5-5","stop_sequence":null,%s,
                     "usage":{"input_tokens":10,"cache_read_input_tokens":100,"cache_creation_input_tokens":5,"output_tokens":7}}"""
                    .formatted(turn).getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, body.length);
            exchange.getResponseBody().write(body);
            exchange.close();
        });
        server.start();
        var properties = new DamiProperties("http://127.0.0.1:" + server.getAddress().getPort(), "test-key", "",
                "claude-haiku-5-5", 100, Duration.ofSeconds(10), Duration.ofSeconds(20), 1, 1, 1, 1, true, null);
        var realClient = new ClaudeDamiClient(new DamiAiConfig().damiChatClient(properties));

        // when & then
        try {
            assertThatThrownBy(() -> realClient.reply(request, tools, false, ClosedInfo.none()))
                    .extracting("errorCode").isEqualTo(ErrorCode.DAMI_PROVIDER_FAILED);
        } finally {
            server.stop(0);
        }
        assertThat(calls).hasValue(2);
        assertThat(output)
                .contains("route=dami model=claude-haiku-5-5 stopReason=" + stopReason
                        + " inputTotal=230 cacheRead=200 cacheWrite=10 output=14 ms=")
                .doesNotContain("RAW_REPLY");
    }

    private String sentSystem() {
        ArgumentCaptor<String> captor = ArgumentCaptor.forClass(String.class);
        verify(spec).system(captor.capture());
        return captor.getValue();
    }

    private String sentUser() {
        ArgumentCaptor<String> captor = ArgumentCaptor.forClass(String.class);
        verify(spec).user(captor.capture());
        return captor.getValue();
    }

    @Test
    void reply_withUi_sendsUiGuide() {
        given(call.chatResponse()).willReturn(response("{\"text\":\"안녕하세요!\"}"));

        client.reply(request, tools, true, ClosedInfo.none());

        assertThat(sentSystem()).isEqualTo(ClaudeDamiClient.SYSTEM_PROMPT + ClaudeDamiClient.UI_GUIDE);
        assertThat(sentUser()).isEqualTo(client.buildUserPrompt(request, ClosedInfo.none()));
    }

    @Test
    void reply_withoutUi_omitsUiGuide() {
        given(call.chatResponse()).willReturn(response("{\"text\":\"안녕하세요!\"}"));

        client.reply(request, tools, false, ClosedInfo.none());

        assertThat(sentSystem()).isEqualTo(ClaudeDamiClient.SYSTEM_PROMPT);
        assertThat(sentUser()).isEqualTo(client.buildUserPrompt(request, ClosedInfo.none()));
    }

    @Test
    @DisplayName("휴무 정보를 받으면 사용자 프롬프트에 실어 보낸다.")
    void reply_withClosedInfo_sendsClosedSection() {
        // given
        given(call.chatResponse()).willReturn(response("{\"text\":\"안녕하세요!\"}"));
        LocalDate start = LocalDate.of(2027, 1, 11);
        var closed = new ClosedInfo(new TripPeriod(start, 0),
                List.of(new PlaceDays("1", "소수박물관", Status.ALL_CLOSED, List.of(start))));

        // when
        client.reply(request, tools, true, closed);

        // then
        assertThat(sentUser()).isEqualTo(client.buildUserPrompt(request, closed))
                .contains("[바구니 휴무] 1월 11일에\n- 소수박물관: 갈 수 없음\n");
    }
}
