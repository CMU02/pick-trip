package travel_agency.pick_trip.domain.recommendation.dto.request;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import java.util.List;
import java.util.Set;
import travel_agency.pick_trip.domain.basket.entity.TravelCondition;
import travel_agency.pick_trip.domain.content.entity.ContentCategory;
import travel_agency.pick_trip.domain.region.Region;

/** {@code travelDate} 는 받기만 하고 추천에는 쓰지 않는다. */
public record RecommendationRequest(
        @NotNull Region region,
        @NotNull @Positive @Max(31) Integer duration,
        LocalDate travelDate,
        Set<TravelCondition> conditions,
        @Size(max = 200) List<@NotNull String> excludeContentIds,
        @Positive @Max(50) Integer size,
        ContentCategory category
) {
}
