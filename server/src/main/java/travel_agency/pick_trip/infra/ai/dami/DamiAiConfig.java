package travel_agency.pick_trip.infra.ai.dami;

import com.anthropic.models.messages.OutputConfig;
import io.micrometer.observation.ObservationRegistry;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import okhttp3.Interceptor;
import okhttp3.Request;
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

    private static final String BEARER_PREFIX = "Bearer ";

    private static final Duration FIRST_RETRY_WAIT = Duration.ofSeconds(1);

    @Bean("damiChatClient")
    ChatClient damiChatClient(DamiProperties properties) {
        // Spring AI 2.0.0 은 키·주소·타임아웃·헤더를 모델 빌더가 아니라 옵션에서 받는다.
        var options = AnthropicChatOptions.builder()
                .apiKey(properties.apiKey())
                .baseUrl(properties.baseUrl())
                .timeout(properties.timeout())
                // SDK 재시도는 timeout 을 시도마다 새로 줘 시간이 늘어난다. 끄고 DamiRetryInterceptor 가 timeout 안에서 다시 보낸다.
                .maxRetries(0)
                .model(properties.model())
                .maxTokens(properties.maxTokens())
                .cacheOptions(AnthropicCacheOptions.builder().strategy(AnthropicCacheStrategy.SYSTEM_AND_TOOLS).build());
        if (StringUtils.hasText(properties.gatewayToken())) {
            options.customHeaders(Map.of("cf-aig-authorization", "Bearer " + properties.gatewayToken()));
        }
        if (StringUtils.hasText(properties.effort())) {
            // 오타가 있으면 모든 요청이 400 이 되므로 부팅에서 막는다.
            options.effort(OutputConfig.Effort.of(properties.effort()).validate());
        }
        AnthropicChatModel model = AnthropicChatModel.builder()
                .options(options.build())
                .httpClientBuilderCustomizer(builder -> builder
                        // 실측에서 가장 긴 요청이 9.3초라, 상한(20초)의 절반 안에 다시 보내면 끝날 시간이 남는다.
                        .interceptor(new DamiRetryInterceptor(properties.timeout().dividedBy(2), FIRST_RETRY_WAIT))
                        .interceptor(apiKeyHeaderInterceptor()))
                .build();
        return chatClient(model);
    }

    /**
     * Spring AI 2.1(Anthropic SDK 3.x)은 API 키를 {@code Authorization: Bearer} 로 보내는데, Cloudflare AI Gateway 의
     * Anthropic 엔드포인트는 이 헤더를 제공자 키로 인식하지 않고 {@code x-api-key} 만 받는다.
     * 그래서 요청 직전에 Bearer 값을 {@code x-api-key} 로 옮겨 2.0.0 때와 같은 헤더로 보낸다.
     * Anthropic API 는 {@code x-api-key} 도 계속 받으므로 게이트웨이를 거치지 않을 때도 그대로 둔다.
     */
    static Interceptor apiKeyHeaderInterceptor() {
        return chain -> {
            Request request = chain.request();
            String authorization = request.header("Authorization");
            if (authorization == null || !authorization.startsWith(BEARER_PREFIX)) {
                return chain.proceed(request);
            }
            return chain.proceed(request.newBuilder()
                    .removeHeader("Authorization")
                    .header("x-api-key", authorization.substring(BEARER_PREFIX.length()))
                    .build());
        };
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
