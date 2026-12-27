package travel_agency.pick_trip.domain.content.client;

import feign.Request;
import feign.Retryer;
import java.util.concurrent.TimeUnit;
import org.springframework.context.annotation.Bean;

/** 화면 조회용 설정. 앱이 10초에 포기하므로 그 전에 DB로 대신 답할 시간을 남긴다(ADR 0039). */
public class TourApiLiveFeignConfig extends TourApiFeignConfig {

    @Bean
    @Override
    public Request.Options tourApiRequestOptions() {
        return new Request.Options(2, TimeUnit.SECONDS, 3, TimeUnit.SECONDS, true);
    }

    /** 다시 시도하는 대신 DB로 답한다. */
    @Bean
    @Override
    public Retryer tourApiRetryer() {
        return Retryer.NEVER_RETRY;
    }
}
