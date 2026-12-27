package travel_agency.pick_trip.domain.content.client;

import feign.RequestInterceptor;
import feign.RequestTemplate;

/** 공공데이터포털 공통 쿼리 파라미터. 인증키는 {@link ServiceKeyClient}가 붙인다. */
public class TourApiRequestInterceptor implements RequestInterceptor {

    @Override
    public void apply(RequestTemplate template) {
        template.query("_type", "json");
        template.query("MobileOS", "ETC");
        template.query("MobileApp", "PickTrip");
    }
}
