package travel_agency.pick_trip.infra.ai.dami;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.BDDMockito.given;
import static org.mockito.Mockito.RETURNS_SELF;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;

import com.anthropic.errors.AnthropicIoException;
import java.io.InterruptedIOException;
import java.net.ConnectException;
import java.net.SocketTimeoutException;
import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.ai.chat.client.ChatClient.CallResponseSpec;
import org.springframework.ai.chat.client.ChatClient.ChatClientRequestSpec;
import org.springframework.ai.chat.messages.AssistantMessage;
import org.springframework.ai.chat.model.ChatResponse;
import org.springframework.ai.chat.model.Generation;
import travel_agency.pick_trip.domain.dami.dto.request.DamiMessageRequest;
import travel_agency.pick_trip.domain.dami.dto.request.DamiTrip;
import travel_agency.pick_trip.domain.dami.dto.response.DamiMood;
import travel_agency.pick_trip.domain.dami.service.DamiToolLimitExceededException;
import travel_agency.pick_trip.domain.dami.service.DamiTools;
import travel_agency.pick_trip.domain.dami.service.DamiTurnTimeoutException;
import travel_agency.pick_trip.gloal.error.ErrorCode;

/** ChatClient 경계를 mock 해 reply() 의 예외 변환을 확인한다. */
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

        assertThatThrownBy(() -> client.reply(request, tools))
                .extracting("errorCode").isEqualTo(ErrorCode.DAMI_TIMEOUT);
    }

    @Test
    void reply_ioCallTimeoutNested_mapsToTimeout() {
        // OkHttp 전체 호출 타임아웃은 InterruptedIOException 이다.
        var nested = new java.io.IOException("wrapped", new InterruptedIOException("timeout"));
        given(call.chatResponse()).willThrow(new AnthropicIoException("Request failed", nested));

        assertThatThrownBy(() -> client.reply(request, tools))
                .extracting("errorCode").isEqualTo(ErrorCode.DAMI_TIMEOUT);
    }

    @Test
    void reply_ioConnectionFailure_mapsToProviderFailed() {
        given(call.chatResponse()).willThrow(new AnthropicIoException("Request failed", new ConnectException("refused")));

        assertThatThrownBy(() -> client.reply(request, tools))
                .extracting("errorCode").isEqualTo(ErrorCode.DAMI_PROVIDER_FAILED);
    }

    @Test
    void reply_toolLimitExceeded_mapsToProviderFailed() {
        given(call.chatResponse()).willThrow(new DamiToolLimitExceededException());

        assertThatThrownBy(() -> client.reply(request, tools))
                .extracting("errorCode").isEqualTo(ErrorCode.DAMI_PROVIDER_FAILED);
    }

    @Test
    void reply_turnDeadlinePassed_mapsToTimeout() {
        given(call.chatResponse()).willThrow(new DamiTurnTimeoutException());

        assertThatThrownBy(() -> client.reply(request, tools))
                .extracting("errorCode").isEqualTo(ErrorCode.DAMI_TIMEOUT);
    }

    @Test
    void reply_otherFailure_mapsToProviderFailed() {
        given(call.chatResponse()).willThrow(new IllegalStateException("boom"));

        assertThatThrownBy(() -> client.reply(request, tools))
                .extracting("errorCode").isEqualTo(ErrorCode.DAMI_PROVIDER_FAILED);
    }

    @Test
    void reply_blankText_mapsToProviderFailed() {
        given(call.chatResponse()).willReturn(response(" "));

        assertThatThrownBy(() -> client.reply(request, tools))
                .extracting("errorCode").isEqualTo(ErrorCode.DAMI_PROVIDER_FAILED);
    }

    @Test
    void reply_validJson_parsed() {
        given(call.chatResponse()).willReturn(response("{\"text\":\"안녕하세요!\",\"mood\":\"happy\"}"));

        DamiModelReply reply = client.reply(request, tools);

        assertThat(reply.text()).isEqualTo("안녕하세요!");
        assertThat(reply.mood()).isEqualTo(DamiMood.happy);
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
    void reply_withUi_sendsUiGuideAndUiFormat() {
        given(call.chatResponse()).willReturn(response("{\"text\":\"안녕하세요!\"}"));

        client.reply(request, tools, true);

        assertThat(sentSystem()).startsWith(ClaudeDamiClient.SYSTEM_PROMPT + ClaudeDamiClient.UI_GUIDE)
                .contains("[ui]", "\"ui\"", "PlaceCard").endsWith(client.outputFormat(true));
        assertThat(sentUser()).isEqualTo(client.buildUserPrompt(request));
    }

    @Test
    void reply_withoutUi_omitsUiGuideAndUiFormat() {
        given(call.chatResponse()).willReturn(response("{\"text\":\"안녕하세요!\"}"));

        client.reply(request, tools, false);

        assertThat(sentSystem()).startsWith(ClaudeDamiClient.SYSTEM_PROMPT)
                .contains("\"suggestions\"").doesNotContain("[ui]", "\"ui\"", "PlaceCard")
                .endsWith(client.outputFormat(false));
        assertThat(sentUser()).isEqualTo(client.buildUserPrompt(request));
    }
}
