package travel_agency.pick_trip.domain.recommendation.service;

import java.util.Set;
import travel_agency.pick_trip.domain.basket.entity.TravelCondition;
import travel_agency.pick_trip.domain.content.entity.ContentCategory;

/** 추천 조건. {@code duration} 은 여행 일수(1 이상), {@code size}·{@code category} 는 null 이면 미지정. */
public record RecommendationCriteria(
        int duration,
        Set<TravelCondition> conditions,
        Set<String> excludeContentIds,
        Integer size,
        ContentCategory category
) {

    public RecommendationCriteria {
        conditions = conditions == null ? Set.of() : Set.copyOf(conditions);
        excludeContentIds = excludeContentIds == null ? Set.of() : Set.copyOf(excludeContentIds);
    }
}
