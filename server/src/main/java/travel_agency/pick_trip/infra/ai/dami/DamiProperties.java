package travel_agency.pick_trip.infra.ai.dami;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

/** 담이(AI 대화) 호출 설정. 키·토큰은 환경변수로만 받는다. */
@ConfigurationProperties("pick-trip.dami")
public record DamiProperties(
        String baseUrl,
        String apiKey,
        String gatewayToken,
        String model,
        Integer maxTokens,
        Duration timeout,
        int guestDailyLimit,
        int userDailyLimit,
        int globalDailyLimit,
        int guestGlobalDailyLimit) {}
