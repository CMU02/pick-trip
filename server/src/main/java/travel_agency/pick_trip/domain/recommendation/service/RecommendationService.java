package travel_agency.pick_trip.domain.recommendation.service;

import java.util.HashSet;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import travel_agency.pick_trip.domain.content.dto.response.ContentSummaryResponse;
import travel_agency.pick_trip.domain.content.entity.DataStatus;
import travel_agency.pick_trip.domain.content.repository.TravelContentRepository;
import travel_agency.pick_trip.domain.content.service.ContentSummaries;
import travel_agency.pick_trip.domain.content.service.ContentTraitService;
import travel_agency.pick_trip.domain.recommendation.dto.request.RecommendationRequest;
import travel_agency.pick_trip.domain.recommendation.dto.response.RecommendationResponse;

@Service
@RequiredArgsConstructor
public class RecommendationService {

    private final TravelContentRepository travelContentRepository;
    private final ContentTraitService contentTraitService;
    private final RecommendationPlanner planner;

    @Transactional(readOnly = true)
    public RecommendationResponse recommend(RecommendationRequest request) {
        List<ContentSummaryResponse> candidates = travelContentRepository
                .findByRegionAndDataStatus(request.region(), DataStatus.ACTIVE).stream()
                .flatMap(c -> ContentSummaries.fromEntity(c).stream())
                .toList();
        var traits = contentTraitService.findTraits(
                candidates.stream().map(ContentSummaryResponse::contentId).toList());
        var criteria = new RecommendationCriteria(
                request.duration(),
                request.conditions(),
                request.excludeContentIds() == null ? null : new HashSet<>(request.excludeContentIds()),
                request.size(),
                request.category());
        return new RecommendationResponse(planner.plan(candidates, traits, criteria));
    }
}
