package travel_agency.pick_trip.domain.dami.dto.request;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.LocalTime;
import java.util.List;
import travel_agency.pick_trip.domain.basket.entity.TravelCondition;
import travel_agency.pick_trip.domain.itinerary.scheduling.TravelMode;

/**
 * region은 Region 이름(null 가능), tripDate·companion도 null 가능.
 *
 * @param companionNote 고를 말에 없는 동행("친구들과", 선택). companion이 있으면 무시한다. 앱은 20자까지 보내고, 이모지처럼
 *                      두 단위로 세는 글자를 감안해 40까지 받는다.
 */
public record DamiTrip(
        @Size(max = 20) String region,
        @Valid DamiTripDate tripDate,
        TravelCondition companion,
        @Size(max = 5) List<@NotNull TravelCondition> styles,
        @Size(max = 2) List<@NotNull TravelMode> travelModes,
        LocalTime departTime,
        @Size(max = 30) List<@NotNull @Valid DamiBasketItem> basket,
        @Size(max = 40) String companionNote) {

    /** 동행 말이 없는 요청(구버전 앱과 같은 모양). */
    public DamiTrip(String region, DamiTripDate tripDate, TravelCondition companion, List<TravelCondition> styles,
            List<TravelMode> travelModes, LocalTime departTime, List<DamiBasketItem> basket) {
        this(region, tripDate, companion, styles, travelModes, departTime, basket, null);
    }
}
