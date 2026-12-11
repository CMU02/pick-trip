package travel_agency.pick_trip.domain.recommendation.dto.response;

import travel_agency.pick_trip.domain.basket.entity.Priority;
import travel_agency.pick_trip.domain.content.dto.response.ContentSummaryResponse;

public record RecommendedItem(ContentSummaryResponse content, Priority priority, String reason) {
}
