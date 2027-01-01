package travel_agency.pick_trip.domain.auth.client;

import feign.Request;
import feign.Retryer;
import feign.codec.Encoder;
import feign.form.FormEncoder;
import java.util.concurrent.TimeUnit;
import org.springframework.context.annotation.Bean;

/** Apple 인증 서버 전용 Feign 설정. */
public class AppleAuthFeignConfig {

    @Bean
    public Encoder appleAuthEncoder() {
        return new FormEncoder();
    }

    /** 무한 대기 방지: connect 3s / read 5s. 본문에 코드와 client_secret이 있어 다른 주소로 따라가지 않는다. */
    @Bean
    public Request.Options appleAuthRequestOptions() {
        return new Request.Options(3, TimeUnit.SECONDS, 5, TimeUnit.SECONDS, false);
    }

    /** 재시도 없음: 코드는 한 번만 쓸 수 있고, 실패하면 앱이 직접 끊는 방법을 안내한다. */
    @Bean
    public Retryer appleAuthRetryer() {
        return Retryer.NEVER_RETRY;
    }
}
