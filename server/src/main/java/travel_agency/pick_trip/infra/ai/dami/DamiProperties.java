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
        // HTTP 요청 하나의 상한. 도구 왕복마다 새로 걸린다.
        Duration timeout,
        // 한 턴 전체 상한. 지나면 다음 도구 호출에서 끊는다(마지막 모델 요청은 timeout 만큼 더 걸릴 수 있다).
        Duration turnTimeout,
        int guestDailyLimit,
        int userDailyLimit,
        int globalDailyLimit,
        int guestGlobalDailyLimit,
        // 담이 A2UI 부품 조합을 켠다. 끄면 앱 배포 없이 부품을 멈출 수 있다.
        boolean uiEnabled,
        // low·medium·high·xhigh·max. 비어 있으면 보내지 않아 모델 기본값으로 돈다.
        String effort) {}
