package travel_agency.pick_trip.infra.ai;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

/** 일정 생성 AI 호출 설정. 모델·키·max-tokens 는 {@code spring.ai.anthropic} 에 있다. */
@ConfigurationProperties("pick-trip.itinerary-ai")
public record ItineraryAiProperties(
        // 재시도와 그 사이 대기까지 모두 합친 상한. 요청 하나에는 남은 시간만 준다.
        Duration timeout,
        // 첫 시도를 뺀 재시도 횟수
        int maxRetries,
        // 첫 시도를 시작한 뒤 이 시간이 지나면 다시 시도하지 않는다.
        Duration retryWithin,
        // low·medium·high·xhigh·max. 비어 있으면 보내지 않아 모델 기본값으로 돈다.
        String effort) {

    /** 단위 없이 적은 90 은 90ms 로 읽힌다. 모든 생성이 실패하므로 부팅에서 막는다. */
    private static final Duration MIN_TIMEOUT = Duration.ofSeconds(1);

    public ItineraryAiProperties {
        if (timeout.compareTo(MIN_TIMEOUT) < 0) {
            throw new IllegalArgumentException("pick-trip.itinerary-ai.timeout 은 1초 이상이어야 합니다. 단위(예: 90s)를 확인하세요.");
        }
        if (retryWithin.isNegative()) {
            throw new IllegalArgumentException("pick-trip.itinerary-ai.retry-within 은 음수일 수 없습니다.");
        }
        if (retryWithin.compareTo(timeout) >= 0) {
            throw new IllegalArgumentException("pick-trip.itinerary-ai.retry-within 은 timeout 보다 짧아야 합니다.");
        }
    }
}
