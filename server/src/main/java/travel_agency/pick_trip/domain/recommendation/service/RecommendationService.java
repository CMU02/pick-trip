package travel_agency.pick_trip.domain.recommendation.service;

import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.function.Predicate;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import travel_agency.pick_trip.domain.content.EverydayStores;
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

    /**
     * {@code keyword} 가 있으면 제목에 포함(대소문자·공백 무시)된 후보만 남긴다.
     * 여행지로 보기 어려운 매장({@link EverydayStores})은 키워드로 그 매장을 찾을 때만 넣는다.
     */
    @Transactional(readOnly = true)
    public List<RecommendedItem> recommend(Region region, RecommendationCriteria criteria, String keyword) {
        return plan(travelContentRepository.findByRegionAndDataStatus(region, DataStatus.ACTIVE), criteria,
                matching(keyword));
    }

    /** 지역과 상관없이 지도 범위 안의 활성 장소만 후보로 쓴다. 나머지 규칙은 지역 추천과 같다. */
    @Transactional(readOnly = true)
    public List<RecommendedItem> recommend(MapBounds bounds, RecommendationCriteria criteria, String keyword) {
        return plan(findIn(bounds), criteria, matching(keyword));
    }

    /** 여행지로 보기 어려운 매장만 고른다. 사용자가 매장을 직접 찾을 때 쓴다. */
    @Transactional(readOnly = true)
    public List<RecommendedItem> recommendStores(Region region, RecommendationCriteria criteria) {
        return plan(travelContentRepository.findByRegionAndDataStatus(region, DataStatus.ACTIVE), criteria,
                ContentSummaryResponse::everydayStore);
    }

    /** 지도 범위 안에서 {@link #recommendStores(Region, RecommendationCriteria)} 와 같이 고른다. */
    @Transactional(readOnly = true)
    public List<RecommendedItem> recommendStores(MapBounds bounds, RecommendationCriteria criteria) {
        return plan(findIn(bounds), criteria, ContentSummaryResponse::everydayStore);
    }

    private List<TravelContent> findIn(MapBounds bounds) {
        return travelContentRepository.findByDataStatusAndLatitudeBetweenAndLongitudeBetween(DataStatus.ACTIVE,
                bounds.south(), bounds.north(), bounds.west(), bounds.east());
    }

    private static Predicate<ContentSummaryResponse> matching(String keyword) {
        String needle = keyword == null || keyword.isBlank() ? null : compact(keyword);
        return c -> c.everydayStore() ? EverydayStores.isNamedBy(c.contentId(), needle)
                : needle == null || (c.title() != null && compact(c.title()).contains(needle));
    }

    /** 사용자가 이름을 띄어 써도 찾도록 공백과 대소문자를 무시한다. */
    private static String compact(String text) {
        return text.replaceAll("\\s", "").toLowerCase(Locale.ROOT);
    }

    private List<RecommendedItem> plan(List<TravelContent> rows, RecommendationCriteria criteria,
                                       Predicate<ContentSummaryResponse> filter) {
        List<ContentSummaryResponse> candidates = rows.stream()
                .flatMap(c -> ContentSummaries.fromEntity(c).stream())
                .filter(filter)
                .toList();
        var traits = contentTraitService.findTraits(
                candidates.stream().map(ContentSummaryResponse::contentId).toList());
        return planner.plan(candidates, traits, criteria);
    }
}
