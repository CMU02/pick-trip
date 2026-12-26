package travel_agency.pick_trip.domain.recommendation.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.BDDMockito.given;
import static org.mockito.Mockito.verify;

import org.junit.jupiter.api.DisplayName;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import travel_agency.pick_trip.domain.content.dto.response.ContentSummaryResponse;
import travel_agency.pick_trip.domain.content.entity.ContentCategory;
import travel_agency.pick_trip.domain.content.entity.DataStatus;
import travel_agency.pick_trip.domain.content.entity.TravelContent;
import travel_agency.pick_trip.domain.content.repository.TravelContentRepository;
import travel_agency.pick_trip.domain.content.service.ContentTraitService;
import travel_agency.pick_trip.domain.recommendation.dto.request.RecommendationRequest;
import travel_agency.pick_trip.domain.recommendation.dto.response.RecommendationResponse;
import travel_agency.pick_trip.domain.region.Region;

@ExtendWith(MockitoExtension.class)
class RecommendationServiceTest {

    @Mock private TravelContentRepository travelContentRepository;
    @Mock private ContentTraitService contentTraitService;
    @Mock private RecommendationPlanner planner;
    @InjectMocks private RecommendationService service;

    private static TravelContent row(String id, Double lat) {
        return TravelContent.builder()
                .sourceContentId(id).contentTypeId("12").title("t" + id)
                .region(Region.HADONG).category(ContentCategory.NATURE)
                .address("a").latitude(lat).longitude(127.6).build();
    }

    @Test
    @SuppressWarnings("unchecked")
    void plansFromActiveRowsWithTraits() {
        given(travelContentRepository.findByRegionAndDataStatus(Region.HADONG, DataStatus.ACTIVE))
                .willReturn(List.of(row("1", 35.1), row("2", null), row("3", 35.2)));
        given(contentTraitService.findTraits(anyCollection())).willReturn(Map.of());
        given(planner.plan(any(), anyMap(), any())).willReturn(List.of());

        RecommendationResponse res = service.recommend(
                new RecommendationRequest(Region.HADONG, 2, null, null, List.of("9"), null, null));

        assertThat(res.items()).isEmpty();
        ArgumentCaptor<List<ContentSummaryResponse>> cands = ArgumentCaptor.forClass(List.class);
        ArgumentCaptor<RecommendationCriteria> crit = ArgumentCaptor.forClass(RecommendationCriteria.class);
        verify(planner).plan(cands.capture(), eq(Map.of()), crit.capture());
        assertThat(cands.getValue()).extracting(ContentSummaryResponse::contentId).containsExactly("1", "3");
        assertThat(crit.getValue().excludeContentIds()).isEqualTo(Set.of("9"));
        ArgumentCaptor<java.util.Collection<String>> ids = ArgumentCaptor.forClass(java.util.Collection.class);
        verify(contentTraitService).findTraits(ids.capture());
        assertThat(ids.getValue()).containsExactlyInAnyOrder("1", "3");
    }

    @Test
    void emptyDb_returnsEmptyItems() {
        given(travelContentRepository.findByRegionAndDataStatus(Region.HADONG, DataStatus.ACTIVE))
                .willReturn(List.of());
        given(contentTraitService.findTraits(anyCollection())).willReturn(Map.of());
        given(planner.plan(any(), anyMap(), any())).willReturn(List.of());

        assertThat(service.recommend(
                new RecommendationRequest(Region.HADONG, 1, null, null, null, null, null)).items()).isEmpty();
    }

    @Test
    @SuppressWarnings("unchecked")
    void recommend_keyword_filtersByTitle() {
        given(travelContentRepository.findByRegionAndDataStatus(Region.HADONG, DataStatus.ACTIVE))
                .willReturn(List.of(row("1", 35.1), row("2", 35.2)));
        given(contentTraitService.findTraits(anyCollection())).willReturn(Map.of());
        given(planner.plan(any(), anyMap(), any())).willReturn(List.of());

        service.recommend(Region.HADONG, new RecommendationCriteria(1, null, null, 5, null), "T2");

        ArgumentCaptor<List<ContentSummaryResponse>> cands = ArgumentCaptor.forClass(List.class);
        verify(planner).plan(cands.capture(), anyMap(), any());
        assertThat(cands.getValue()).extracting(ContentSummaryResponse::contentId).containsExactly("2");
    }

    @Test
    @SuppressWarnings("unchecked")
    @DisplayName("지도 범위로 고르면 지역을 가리지 않고 범위 안 활성 장소만 후보로 쓰며, 키워드와 조건은 그대로 적용한다.")
    void recommend_bounds_usesPlacesInsideMap() {
        // given
        given(travelContentRepository.findByDataStatusAndLatitudeBetweenAndLongitudeBetween(
                DataStatus.ACTIVE, 35.0, 35.3, 127.5, 127.7)).willReturn(List.of(row("1", 35.1), row("2", 35.2)));
        given(contentTraitService.findTraits(anyCollection())).willReturn(Map.of());
        given(planner.plan(any(), anyMap(), any())).willReturn(List.of());
        var criteria = new RecommendationCriteria(1, null, Set.of("9"), 5, ContentCategory.NATURE);

        // when
        service.recommend(new MapBounds(35.0, 127.5, 35.3, 127.7), criteria, "T2");

        // then
        ArgumentCaptor<List<ContentSummaryResponse>> cands = ArgumentCaptor.forClass(List.class);
        verify(planner).plan(cands.capture(), anyMap(), eq(criteria));
        assertThat(cands.getValue()).extracting(ContentSummaryResponse::contentId).containsExactly("2");
    }
}
