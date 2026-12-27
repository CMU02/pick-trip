package travel_agency.pick_trip.domain.content.client;

import org.springframework.cloud.openfeign.FeignClient;

/**
 * 사용자가 화면에서 기다리는 조회용 TourAPI 클라이언트. 수집용 {@link TourApiClient}와 같은 API를 짧게 기다린다.
 * {@code primary = false}라서 {@link TourApiClient}를 주입받는 수집 코드에는 섞이지 않는다.
 */
@FeignClient(
        name = "tour-api-live",
        url = "${tour-api.base-url}",
        configuration = TourApiLiveFeignConfig.class,
        primary = false
)
public interface TourApiLiveClient extends TourApiClient {
}
