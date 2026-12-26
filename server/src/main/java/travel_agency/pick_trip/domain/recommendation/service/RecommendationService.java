package travel_agency.pick_trip.domain.recommendation.service;

import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import travel_agency.pick_trip.domain.content.dto.response.ContentSummaryResponse;
import travel_agency.pick_trip.domain.content.entity.DataStatus;
import travel_agency.pick_trip.domain.content.entity.TravelContent;
import travel_agency.pick_trip.domain.content.repository.TravelContentRepository;
import travel_agency.pick_trip.domain.content.service.ContentSummaries;
import travel_agency.pick_trip.domain.content.service.ContentTraitService;
import travel_agency.pick_trip.domain.recommendation.dto.request.RecommendationRequest;
import travel_agency.pick_trip.domain.recommendation.dto.response.RecommendationResponse;
import travel_agency.pick_trip.domain.recommendation.dto.response.RecommendedItem;
import travel_agency.pick_trip.domain.region.Region;

@Service
@RequiredArgsConstructor
public class RecommendationService {

    private final TravelContentRepository travelContentRepository;
    private final ContentTraitService contentTraitService;
    private final RecommendationPlanner planner;

    @Transactional(readOnly = true)
    public RecommendationResponse recommend(RecommendationRequest request) {
        var criteria = new RecommendationCriteria(
                request.duration(),
                request.conditions(),
                request.excludeContentIds() == null ? null : new HashSet<>(request.excludeContentIds()),
                request.size(),
                request.category());
        return new RecommendationResponse(recommend(request.region(), criteria, null));
    }

    /** {@code keyword} 가 있으면 제목에 포함(대소문자 무시)된 후보만 남긴다. */
    @Transactional(readOnly = true)
    public List<RecommendedItem> recommend(Region region, RecommendationCriteria criteria, String keyword) {
        return plan(travelContentRepository.findByRegionAndDataStatus(region, DataStatus.ACTIVE), criteria, keyword);
    }

    /** 지역과 상관없이 지도 범위 안의 활성 장소만 후보로 쓴다. 나머지 규칙은 지역 추천과 같다. */
    @Transactional(readOnly = true)
    public List<RecommendedItem> recommend(MapBounds bounds, RecommendationCriteria criteria, String keyword) {
        return plan(travelContentRepository.findByDataStatusAndLatitudeBetweenAndLongitudeBetween(DataStatus.ACTIVE,
                bounds.south(), bounds.north(), bounds.west(), bounds.east()), criteria, keyword);
    }

    private List<RecommendedItem> plan(List<TravelContent> rows, RecommendationCriteria criteria, String keyword) {
        String needle = keyword == null || keyword.isBlank() ? null : keyword.strip().toLowerCase(Locale.ROOT);
        List<ContentSummaryResponse> candidates = rows.stream()
                .flatMap(c -> ContentSummaries.fromEntity(c).stream())
                .filter(c -> needle == null
                        || (c.title() != null && c.title().toLowerCase(Locale.ROOT).contains(needle)))
                .toList();
        var traits = contentTraitService.findTraits(
                candidates.stream().map(ContentSummaryResponse::contentId).toList());
        return planner.plan(candidates, traits, criteria);
    }
}
