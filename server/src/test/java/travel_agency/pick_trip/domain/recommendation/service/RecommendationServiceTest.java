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
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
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

    private static final String OLIVE_YOUNG = "3307715";
    private static final String HOMEPLUS = "2930638";

    private static TravelContent named(String id, String title) {
        return TravelContent.builder()
                .sourceContentId(id).contentTypeId("38").title(title)
                .region(Region.YEONGJU).category(ContentCategory.ATTRACTION)
                .address("a").latitude(36.8).longitude(128.6).build();
    }

    private void givenYeongju() {
        given(travelContentRepository.findByRegionAndDataStatus(Region.YEONGJU, DataStatus.ACTIVE))
                .willReturn(List.of(named(OLIVE_YOUNG, "올리브영 경북영주역점"), named(HOMEPLUS, "홈플러스 영주점"),
                        named("5", "영주 365시장")));
        given(contentTraitService.findTraits(anyCollection())).willReturn(Map.of());
        given(planner.plan(any(), anyMap(), any())).willReturn(List.of());
    }

    @SuppressWarnings("unchecked")
    private List<String> plannedIds() {
        ArgumentCaptor<List<ContentSummaryResponse>> cands = ArgumentCaptor.forClass(List.class);
        verify(planner).plan(cands.capture(), anyMap(), any());
        return cands.getValue().stream().map(ContentSummaryResponse::contentId).toList();
    }

    @ParameterizedTest
    @CsvSource(nullValues = "null", value = {
            "null, 5",
            "' ', 5",
            // 매장 이름에도 든 지명이지만 매장을 찾는 말이 아니다.
            "영주, 5",
            "올리브영, 3307715",
            "올리브영 영주, 3307715",
            "대형 마트, 2930638",
            // 띄어 써도 같은 이름이다.
            "영주 365 시장, 5",
            "영주365시장, 5",
    })
    @DisplayName("매장은 키워드로 그 매장을 찾을 때만 후보에 넣고, 시장은 그대로 둔다.")
    void recommend_storesOnlyWhenNamed(String keyword, String expected) {
        // given
        givenYeongju();

        // when
        service.recommend(Region.YEONGJU, new RecommendationCriteria(1, null, null, 5, null), keyword);

        // then
        assertThat(plannedIds()).containsExactly(expected);
    }

    @Test
    @DisplayName("매장을 직접 찾으면 매장만 후보로 쓴다.")
    void recommendStores_onlyStores() {
        // given
        givenYeongju();

        // when
        service.recommendStores(Region.YEONGJU, new RecommendationCriteria(1, null, null, 12, null));

        // then
        assertThat(plannedIds()).containsExactly(OLIVE_YOUNG, HOMEPLUS);
    }
}
