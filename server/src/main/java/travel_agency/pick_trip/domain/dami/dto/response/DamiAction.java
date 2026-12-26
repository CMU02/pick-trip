package travel_agency.pick_trip.domain.dami.dto.response;

import com.fasterxml.jackson.annotation.JsonFormat;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import travel_agency.pick_trip.domain.basket.entity.Priority;
import travel_agency.pick_trip.domain.basket.entity.TravelCondition;
import travel_agency.pick_trip.domain.itinerary.scheduling.TravelMode;

/**
 * 타입별로 쓰는 필드만 채운다.
 *
 * @param reason 바꾼 이유 한 줄(60자 이내). 모든 타입에 쓰며, 없거나 규칙에 어긋나면 null 이다.
 */
public record DamiAction(
        DamiActionType type,
        String region,
        LocalDate startDate,
        Integer nights,
        TravelCondition companion,
        List<TravelCondition> styles,
        List<TravelMode> travelModes,
        List<String> contentIds,
        Priority priority,
        Integer stayMinutes,
        @JsonFormat(pattern = "HH:mm") LocalTime departTime,
        String reason) {

    /** 이유 없는 action. */
    public DamiAction(DamiActionType type, String region, LocalDate startDate, Integer nights,
            TravelCondition companion, List<TravelCondition> styles, List<TravelMode> travelModes,
            List<String> contentIds, Priority priority, Integer stayMinutes, LocalTime departTime) {
        this(type, region, startDate, nights, companion, styles, travelModes, contentIds, priority, stayMinutes,
                departTime, null);
    }
}
