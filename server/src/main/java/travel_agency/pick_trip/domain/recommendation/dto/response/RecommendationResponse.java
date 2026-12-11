package travel_agency.pick_trip.domain.recommendation.dto.response;

import java.util.List;

public record RecommendationResponse(List<RecommendedItem> items) {
}
