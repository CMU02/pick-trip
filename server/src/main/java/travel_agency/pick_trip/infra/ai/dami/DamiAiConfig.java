package travel_agency.pick_trip.infra.ai.dami;

import io.micrometer.observation.ObservationRegistry;
import java.util.List;
import java.util.Map;
import org.springframework.ai.anthropic.AnthropicCacheOptions;
import org.springframework.ai.anthropic.AnthropicCacheStrategy;
import org.springframework.ai.anthropic.AnthropicChatModel;
import org.springframework.ai.anthropic.AnthropicChatOptions;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.ai.chat.client.advisor.ToolCallingAdvisor;
import org.springframework.ai.chat.model.ChatModel;
import org.springframework.ai.model.tool.ToolCallingManager;
import org.springframework.ai.tool.execution.DefaultToolExecutionExceptionProcessor;
import org.springframework.ai.tool.execution.ToolExecutionExceptionProcessor;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.util.StringUtils;
import travel_agency.pick_trip.domain.dami.service.DamiToolLimitExceededException;
import travel_agency.pick_trip.domain.dami.service.DamiTurnTimeoutException;

/**
 * 담이 전용 Haiku 연결. 일정 생성이 쓰는 자동 구성 ChatModel 을 가리지 않도록
 * 모델은 빈으로 등록하지 않고 ChatClient 하나만 노출한다.
 */
@Configuration
public class DamiAiConfig {

    @Bean("damiChatClient")
    ChatClient damiChatClient(DamiProperties properties) {
        // Spring AI 2.0.0 은 키·주소·타임아웃·헤더를 모델 빌더가 아니라 옵션에서 받는다.
        var options = AnthropicChatOptions.builder()
                .apiKey(properties.apiKey())
                .baseUrl(properties.baseUrl())
                .timeout(properties.timeout())
                // timeout 은 HTTP 요청마다라 도구 왕복이 쌓이면 길어진다. SDK 재시도로 그 시간이 더 늘지 않게 끈다.
                .maxRetries(0)
                .model(properties.model())
                .maxTokens(properties.maxTokens())
                .cacheOptions(AnthropicCacheOptions.builder().strategy(AnthropicCacheStrategy.SYSTEM_AND_TOOLS).build());
        if (StringUtils.hasText(properties.gatewayToken())) {
            options.customHeaders(Map.of("cf-aig-authorization", "Bearer " + properties.gatewayToken()));
        }
        AnthropicChatModel model = AnthropicChatModel.builder().options(options.build()).build();
        return chatClient(model);
    }

    /**
     * Spring AI 2.0.0 에서 도구 실행은 모델이 아니라 ChatClient 가 자동으로 붙이는 ToolCallingAdvisor 가 한다
     * (모델 빌더의 toolCallingManager 는 deprecated, 도구 정의 해석에만 쓰인다). 그래서 advisor 쪽 매니저를 바꾼다.
     */
    static ChatClient chatClient(ChatModel model) {
        return ChatClient.builder(model, ObservationRegistry.NOOP, null, null,
                ToolCallingAdvisor.builder().toolCallingManager(toolCallingManager())).build();
    }

    /** 도구 예외는 기본적으로 모델에게 문자열로 돌아가 루프가 이어진다. 호출 한도·턴 시간 초과만 호출 밖으로 던진다. */
    static ToolCallingManager toolCallingManager() {
        return ToolCallingManager.builder()
                .toolExecutionExceptionProcessor(toolExecutionExceptionProcessor())
                .build();
    }

    static ToolExecutionExceptionProcessor toolExecutionExceptionProcessor() {
        return DefaultToolExecutionExceptionProcessor.builder()
                .rethrowExceptions(List.of(DamiToolLimitExceededException.class, DamiTurnTimeoutException.class))
                .build();
    }
}
