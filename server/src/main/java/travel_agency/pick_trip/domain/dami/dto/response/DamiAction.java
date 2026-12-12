package travel_agency.pick_trip.domain.dami.dto.response;

import java.time.LocalDate;
import java.util.List;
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
        List<String> contentIds) {}
