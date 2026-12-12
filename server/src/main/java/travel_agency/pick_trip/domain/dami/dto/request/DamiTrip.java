package travel_agency.pick_trip.domain.dami.dto.request;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.LocalTime;
import java.util.List;
import travel_agency.pick_trip.domain.basket.entity.TravelCondition;
import travel_agency.pick_trip.domain.itinerary.scheduling.TravelMode;

/** region은 Region 이름(null 가능), tripDate·companion도 null 가능. */
public record DamiTrip(
        @Size(max = 20) String region,
        @Valid DamiTripDate tripDate,
        TravelCondition companion,
        List<TravelCondition> styles,
        List<TravelMode> travelModes,
        LocalTime departTime,
        @Size(max = 30) List<@NotNull @Valid DamiBasketItem> basket) {}
