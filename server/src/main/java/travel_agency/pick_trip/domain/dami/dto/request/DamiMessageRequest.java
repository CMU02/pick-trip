package travel_agency.pick_trip.domain.dami.dto.request;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import java.util.List;

/**
 * 담이 대화 요청.
 *
 * @param supportedCatalogIds 앱이 그릴 수 있는 A2UI 카탈로그 id 목록(선택). 구버전 앱은 보내지 않는다.
 * @param mapView             앱이 지금 보여 주는 지도 범위(선택). 어긋난 값은 {@code DamiService} 가 없는 것으로 바꾼다.
 */
public record DamiMessageRequest(
        @NotBlank @Size(max = 500) String message,
        @NotNull @Size(max = 20) List<@NotNull @Valid DamiHistoryTurn> history,
        @NotNull @Valid DamiTrip trip,
        @NotNull LocalDate today,
        @Size(max = 5) List<@NotBlank @Size(max = 64) String> supportedCatalogIds,
        DamiMapView mapView) {

    /** 지도 범위가 없는 요청. */
    public DamiMessageRequest(String message, List<DamiHistoryTurn> history, DamiTrip trip, LocalDate today,
            List<String> supportedCatalogIds) {
        this(message, history, trip, today, supportedCatalogIds, null);
    }

    /** 카탈로그 정보가 없는 요청(구버전 앱과 같은 모양). */
    public DamiMessageRequest(String message, List<DamiHistoryTurn> history, DamiTrip trip, LocalDate today) {
        this(message, history, trip, today, null, null);
    }

    /** 앱이 이 카탈로그를 그릴 수 있다고 알렸는지. 목록이 없으면 false 다. */
    public boolean supportsCatalog(String catalogId) {
        return supportedCatalogIds != null && catalogId != null && supportedCatalogIds.contains(catalogId);
    }
}
