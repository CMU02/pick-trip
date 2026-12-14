package travel_agency.pick_trip.domain.dami.dto.response;

import com.fasterxml.jackson.annotation.JsonFormat;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import travel_agency.pick_trip.domain.basket.entity.Priority;
import travel_agency.pick_trip.domain.basket.entity.TravelCondition;
import travel_agency.pick_trip.domain.itinerary.scheduling.TravelMode;

/** 타입별로 쓰는 필드만 채운다. */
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
        @JsonFormat(pattern = "HH:mm") LocalTime departTime) {}
