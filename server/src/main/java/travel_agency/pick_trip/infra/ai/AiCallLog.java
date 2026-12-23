package travel_agency.pick_trip.infra.ai;

import lombok.extern.slf4j.Slf4j;
import org.springframework.ai.chat.metadata.Usage;
import org.springframework.ai.chat.model.ChatResponse;
import org.springframework.ai.chat.model.Generation;

/** AI 호출의 종료 사유와 토큰 수를 남긴다. 프롬프트와 응답 원문은 남기지 않는다. */
@Slf4j
public final class AiCallLog {

    private AiCallLog() {
    }

    /**
     * 한 줄을 남기고 종료 사유를 돌려준다. 도구 루프를 돈 호출의 토큰 수는 모든 왕복의 합계다.
     * inputTotal 은 캐시 읽기·쓰기를 포함한 입력 전체다(Spring AI 2.1 의 promptTokens).
     * 응답 content 가 비어 있으면 Spring AI 가 종료 사유와 그 왕복의 토큰 수를 버려 stopReason 이 null 로 남는다.
     */
    public static String record(String route, ChatResponse response, long startNanos) {
        if (response == null) {
            return null;
        }
        Generation result = response.getResult();
        String stopReason = result == null ? null : result.getMetadata().getFinishReason();
        Usage usage = response.getMetadata().getUsage();
        log.info("AI 호출 route={} model={} stopReason={} inputTotal={} cacheRead={} cacheWrite={} output={} ms={}",
                route, response.getMetadata().getModel(), stopReason, usage.getPromptTokens(),
                usage.getCacheReadInputTokens(), usage.getCacheWriteInputTokens(), usage.getCompletionTokens(),
                (System.nanoTime() - startNanos) / 1_000_000);
        return stopReason;
    }

    /** 거절되거나 출력 상한에서 잘린 응답인지. 이런 응답은 JSON 이 우연히 읽혀도 쓰지 않는다. */
    public static boolean isCutOff(String stopReason) {
        return "refusal".equals(stopReason) || "max_tokens".equals(stopReason);
    }
}
