package travel_agency.pick_trip.domain.dami.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.BDDMockito.given;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;

import java.util.List;
import java.util.Optional;
import java.util.Set;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import travel_agency.pick_trip.domain.basket.entity.Priority;
import travel_agency.pick_trip.domain.basket.entity.TravelCondition;
import travel_agency.pick_trip.domain.content.dto.response.ContentSummaryResponse;
import travel_agency.pick_trip.domain.content.entity.ContentCategory;
import travel_agency.pick_trip.domain.content.entity.ContentDetail;
import travel_agency.pick_trip.domain.content.entity.DataStatus;
import travel_agency.pick_trip.domain.content.entity.TravelContent;
import travel_agency.pick_trip.domain.content.entity.WalkingLevel;
import travel_agency.pick_trip.domain.content.repository.ContentDetailRepository;
import travel_agency.pick_trip.domain.content.repository.TravelContentRepository;
import travel_agency.pick_trip.domain.content.service.ContentTraitService;
import travel_agency.pick_trip.domain.content.service.ContentTraits;
import travel_agency.pick_trip.domain.dami.service.DamiTools.PlaceDetail;
import travel_agency.pick_trip.domain.dami.service.DamiTools.PlaceHit;
import travel_agency.pick_trip.domain.dami.service.DamiTools.RegionInfo;
import travel_agency.pick_trip.domain.dami.service.DamiTools.ToolNotice;
import travel_agency.pick_trip.domain.recommendation.dto.response.RecommendedItem;
import travel_agency.pick_trip.domain.recommendation.service.MapBounds;
import travel_agency.pick_trip.domain.recommendation.service.RecommendationCriteria;
import travel_agency.pick_trip.domain.recommendation.service.RecommendationService;
import travel_agency.pick_trip.domain.region.Region;

class DamiToolsTest {

    private static final MapBounds BOUNDS = new MapBounds(35.0, 127.6, 35.2, 127.8);

    private final RecommendationService recommendation = mock(RecommendationService.class);
    private final ContentDetailRepository details = mock(ContentDetailRepository.class);
    private final TravelContentRepository contents = mock(TravelContentRepository.class);
    private final ContentTraitService traits = mock(ContentTraitService.class);
    private DamiTools tools;

    @BeforeEach
    void setUp() {
        tools = new DamiTools(recommendation, details, contents, traits, 6);
    }

    private static RecommendedItem item(String id) {
        var c = new ContentSummaryResponse(id, "녹차" + id, 12, "하동군", null, 35.0, 127.0,
                ContentCategory.NATURE, null, false, "HADONG", null);
        return new RecommendedItem(c, Priority.PREFERRED, "이유" + id);
    }

    @Test
    void listRegions_returnsAllWithProvince() {
        @SuppressWarnings("unchecked") List<RegionInfo> res = (List<RegionInfo>) tools.listRegions();

        assertThat(res).hasSize(Region.values().length);
        assertThat(res).anySatisfy(r -> {
            assertThat(r.id()).isEqualTo("HADONG");
            assertThat(r.name()).isEqualTo("하동");
            assertThat(r.provinceName()).isEqualTo("경상남도");
        });
    }

    @Test
    @SuppressWarnings("unchecked")
    void findPlaces_keywordFilters() {
        given(recommendation.recommend(any(Region.class), any(), any())).willReturn(List.of(item("1")));

        Object res = tools.findPlaces("HADONG", "녹차", "nature", List.of("WITH_CHILD", "bogus"), List.of("9"), 3, null);

        assertThat((List<PlaceHit>) res).singleElement().satisfies(h -> {
            assertThat(h.contentId()).isEqualTo("1");
            assertThat(h.category()).isEqualTo("NATURE");
            assertThat(h.reason()).isEqualTo("이유1");
        });
        var crit = ArgumentCaptor.forClass(RecommendationCriteria.class);
        verify(recommendation).recommend(org.mockito.ArgumentMatchers.eq(Region.HADONG), crit.capture(),
                org.mockito.ArgumentMatchers.eq("녹차"));
        assertThat(crit.getValue().duration()).isEqualTo(1);
        assertThat(crit.getValue().size()).isEqualTo(3);
        assertThat(crit.getValue().category()).isEqualTo(ContentCategory.NATURE);
        assertThat(crit.getValue().conditions()).containsExactly(TravelCondition.WITH_CHILD);
        assertThat(crit.getValue().excludeContentIds()).containsExactly("9");
    }

    @Test
    @SuppressWarnings("unchecked")
    @DisplayName("찾은 장소마다 저장된 걷기 난이도를 알려 주고, 값이 없으면 비운다.")
    void findPlaces_includesWalkingLevel() {
        // given
        given(recommendation.recommend(any(Region.class), any(), any())).willReturn(List.of(item("1"), item("2")));
        given(traits.findTraits(List.of("1", "2"))).willReturn(java.util.Map.of("1",
                new ContentTraits(WalkingLevel.HARD, null, null)));

        // when
        Object res = tools.findPlaces("HADONG", null, null, List.of("WITH_CHILD"), null, null, null);

        // then
        assertThat((List<PlaceHit>) res).extracting(PlaceHit::walkingLevel).containsExactly("HARD", null);
    }

    @Test
    void findPlaces_unknownRegion_notice() {
        assertThat(tools.findPlaces("서울", null, null, null, null, null, null))
                .isEqualTo(new ToolNotice("지원하지 않는 지역이에요. listRegions로 지원 지역을 확인하세요."));
        verify(recommendation, times(0)).recommend(any(Region.class), any(), any());
    }

    @Test
    @DisplayName("모르는 category는 조용히 무시하지 않고 쓸 수 있는 값을 알려 준다.")
    void findPlaces_unknownCategory_noticeWithValidValues() {
        // when
        Object res = tools.findPlaces("HADONG", null, "카페", null, null, null, null);

        // then
        assertThat(res).isEqualTo(new ToolNotice("모르는 category예요. "
                + "[FOOD, FESTIVAL, ATTRACTION, CULTURE, NATURE, EXPERIENCE] 중 하나로 다시 부르거나 category를 빼세요."));
        verify(recommendation, times(0)).recommend(any(Region.class), any(), any());
    }

    @Test
    void findPlaces_sizeCappedAt12() {
        given(recommendation.recommend(any(Region.class), any(), any())).willReturn(List.of());

        tools.findPlaces("HADONG", null, null, null, null, 99, false);
        tools.findPlaces("HADONG", null, null, null, null, null, null);

        var crit = ArgumentCaptor.forClass(RecommendationCriteria.class);
        verify(recommendation, times(2)).recommend(any(Region.class), crit.capture(), any());
        assertThat(crit.getAllValues()).extracting(RecommendationCriteria::size).containsExactly(12, 5);
    }

    @Test
    @DisplayName("장소를 찾지 못한 경우와 상세 정보만 없는 경우의 안내가 다르다.")
    void getPlaceDetail_unknownPlaceAndMissingDetail_differentNotices() {
        // given
        var active = TravelContent.builder().sourceContentId("1").contentTypeId("12").title("차밭")
                .region(Region.HADONG).category(ContentCategory.NATURE).address("하동군").build();
        var gone = TravelContent.builder().sourceContentId("2").contentTypeId("12").title("폐업")
                .region(Region.HADONG).category(ContentCategory.NATURE).address("a")
                .dataStatus(DataStatus.INACTIVE).build();
        given(details.findById(any())).willReturn(Optional.empty());
        given(contents.findById("x")).willReturn(Optional.empty());
        given(contents.findById("1")).willReturn(Optional.of(active));
        given(contents.findById("2")).willReturn(Optional.of(gone));

        // when & then
        var notFound = new ToolNotice(
                "이 contentId의 장소를 찾지 못했어요. findPlaces로 다시 찾아 그 결과의 contentId를 쓰세요.");
        assertThat(tools.getPlaceDetail(null)).isEqualTo(notFound);
        assertThat(tools.getPlaceDetail(" ")).isEqualTo(notFound);
        assertThat(tools.getPlaceDetail("x")).isEqualTo(notFound);
        assertThat(tools.getPlaceDetail("2")).isEqualTo(notFound);
        assertThat(tools.getPlaceDetail("1")).isEqualTo(new ToolNotice(
                "이 장소는 운영시간·주차 같은 상세 정보가 아직 없어요. 모른다고 말하고 상세 화면을 안내하세요."));
    }

    @Test
    void getPlaceDetail_found() {
        var d = ContentDetail.builder().useTime("09-18").restDate("월").parking("가능")
                .chkBabyCarriage("가능").useFee("무료").build();
        var c = TravelContent.builder().sourceContentId("1").contentTypeId("12").title("차밭")
                .region(Region.HADONG).category(ContentCategory.NATURE).address("하동군").build();
        given(details.findById("1")).willReturn(Optional.of(d));
        given(contents.findById("1")).willReturn(Optional.of(c));
        given(traits.findTraits(Set.of("1"))).willReturn(java.util.Map.of());

        PlaceDetail res = (PlaceDetail) tools.getPlaceDetail("1");

        assertThat(res.title()).isEqualTo("차밭");
        assertThat(res.useTime()).isEqualTo("09-18");
        assertThat(res.familyTags()).isEmpty();
    }

    @Test
    void seventhCall_returnsLimitNotice_withoutQuerying() {
        for (int i = 0; i < 6; i++) {
            tools.getPlaceDetail("x");
        }
        verify(details, times(6)).findById("x");

        assertThat(tools.getPlaceDetail("x"))
                .isEqualTo(new ToolNotice("도구 호출 한도에 닿았어요. 지금까지의 정보로 답하세요."));
        assertThat(tools.listRegions()).isInstanceOf(ToolNotice.class);
        verify(details, times(6)).findById("x");
    }

    @Test
    void findPlaces_sanitizesInputs() {
        given(recommendation.recommend(any(Region.class), any(), any())).willReturn(List.of());

        Object res = tools.findPlaces("HADONG", null, " ", null, java.util.Arrays.asList("9", null, " ", " 8 "), -3, null);

        assertThat(res).isEqualTo(List.of());
        var crit = ArgumentCaptor.forClass(RecommendationCriteria.class);
        verify(recommendation).recommend(any(Region.class), crit.capture(), any());
        assertThat(crit.getValue().excludeContentIds()).containsExactlyInAnyOrder("9", "8");
        assertThat(crit.getValue().category()).isNull();
        assertThat(crit.getValue().size()).isEqualTo(1);
    }

    @Test
    void getPlaceDetail_returnsTraitsAndTags_andHidesInactive() {
        var d = ContentDetail.builder().useTime("09-18").build();
        var active = TravelContent.builder().sourceContentId("1").contentTypeId("12").title("차밭")
                .region(Region.HADONG).category(ContentCategory.NATURE).address("하동군").build();
        var gone = TravelContent.builder().sourceContentId("2").contentTypeId("12").title("폐업")
                .region(Region.HADONG).category(ContentCategory.NATURE).address("a")
                .dataStatus(travel_agency.pick_trip.domain.content.entity.DataStatus.INACTIVE).build();
        given(details.findById("1")).willReturn(Optional.of(d));
        given(details.findById("2")).willReturn(Optional.of(d));
        given(contents.findById("1")).willReturn(Optional.of(active));
        given(contents.findById("2")).willReturn(Optional.of(gone));
        given(traits.findTraits(Set.of("1"))).willReturn(java.util.Map.of("1",
                new travel_agency.pick_trip.domain.content.service.ContentTraits(
                        travel_agency.pick_trip.domain.content.entity.WalkingLevel.EASY,
                        travel_agency.pick_trip.domain.content.entity.IndoorOutdoor.OUTDOOR,
                        Set.of(travel_agency.pick_trip.domain.content.entity.FamilyTag.values()[0]))));

        PlaceDetail res = (PlaceDetail) tools.getPlaceDetail(" 1 ");

        assertThat(res.walkingLevel()).isEqualTo("EASY");
        assertThat(res.indoorOutdoor()).isEqualTo("OUTDOOR");
        assertThat(res.familyTags()).hasSize(1);
        assertThat(tools.getPlaceDetail("2")).isInstanceOf(ToolNotice.class);
    }

    @Test
    void callsPastLimitPlusTwo_throwToStopToolLoop() {
        // 6회까지는 정상, 7·8회는 한도 안내, 9회째부터는 루프를 끊도록 예외를 던진다.
        for (int i = 0; i < 6; i++) {
            assertThat(tools.listRegions()).isNotInstanceOf(ToolNotice.class);
        }
        assertThat(tools.listRegions()).isInstanceOf(ToolNotice.class);
        assertThat(tools.getPlaceDetail("x")).isInstanceOf(ToolNotice.class);

        assertThatThrownBy(() -> tools.findPlaces("HADONG", null, null, null, null, null, null))
                .isInstanceOf(DamiToolLimitExceededException.class);
        verify(recommendation, times(0)).recommend(any(Region.class), any(), any());
    }

    @Test
    void callAfterTurnDeadline_throwsTurnTimeout() {
        var now = java.time.Instant.parse("2026-12-12T03:00:00Z");
        var clock = java.time.Clock.fixed(now, java.time.ZoneOffset.UTC);
        var onTime = new DamiTools(recommendation, details, contents, traits, 6, clock, now);
        var late = new DamiTools(recommendation, details, contents, traits, 6, clock, now.minusMillis(1));

        assertThat(onTime.listRegions()).isNotInstanceOf(ToolNotice.class);
        assertThatThrownBy(late::listRegions).isInstanceOf(DamiTurnTimeoutException.class);
        assertThatThrownBy(() -> late.findPlaces("HADONG", null, null, null, null, null, null))
                .isInstanceOf(DamiTurnTimeoutException.class);
        verify(recommendation, times(0)).recommend(any(Region.class), any(), any());
    }

    private DamiTools mapTools() {
        return new DamiTools(recommendation, details, contents, traits, 6, java.time.Clock.systemUTC(),
                java.time.Instant.MAX, BOUNDS);
    }

    @Test
    @SuppressWarnings("unchecked")
    @DisplayName("nearMap이면 지역 값과 상관없이 지도 범위에서 찾고, 나머지 조건은 그대로 넘기며 찾은 id를 기억한다.")
    void findPlaces_nearMap_searchesBoundsAndRemembersIds() {
        // given
        var mapTools = mapTools();
        given(recommendation.recommend(any(MapBounds.class), any(), any())).willReturn(List.of(item("1"), item("2")));

        // when
        Object res = mapTools.findPlaces(null, "녹차", "nature", List.of("WITH_CHILD"), List.of("9"), 3, true);
        Object unknownRegion = mapTools.findPlaces("서울", null, null, null, null, null, true);

        // then
        assertThat((List<PlaceHit>) res).extracting(PlaceHit::contentId).containsExactly("1", "2");
        assertThat(unknownRegion).isInstanceOf(List.class);
        var crit = ArgumentCaptor.forClass(RecommendationCriteria.class);
        verify(recommendation).recommend(org.mockito.ArgumentMatchers.eq(BOUNDS), crit.capture(),
                org.mockito.ArgumentMatchers.eq("녹차"));
        assertThat(crit.getValue()).isEqualTo(new RecommendationCriteria(1, Set.of(TravelCondition.WITH_CHILD),
                Set.of("9"), 3, ContentCategory.NATURE));
        verify(recommendation, times(0)).recommend(any(Region.class), any(), any());
        assertThat(mapTools.nearMapIds()).containsExactlyInAnyOrder("1", "2");
    }

    @Test
    @DisplayName("지도 안에 맞는 장소가 없으면 지역이 있을 때와 없을 때 할 일을 나눠 알리고, 지역에서 찾은 id는 지도 id로 세지 않는다.")
    void findPlaces_nearMapEmpty_noticeToWiden() {
        // given
        var mapTools = mapTools();
        given(recommendation.recommend(any(MapBounds.class), any(), any())).willReturn(List.of());
        given(recommendation.recommend(any(Region.class), any(), any())).willReturn(List.of(item("1")));

        // when
        Object nearMap = mapTools.findPlaces("HADONG", null, null, null, null, null, true);
        Object region = mapTools.findPlaces("HADONG", null, null, null, null, null, false);

        // then
        assertThat(nearMap).isEqualTo(new ToolNotice(
                "지금 보는 지도 안에는 맞는 장소가 없어요. 여행 지역이 정해졌으면 nearMap 없이 그 지역 전체에서 다시 찾고, 지역 전체로 넓혀 찾았다고 말하세요. "
                        + "지역이 없으면 이 근처에는 안내할 장소가 없다고 말하고 지역별 대표 장소를 찾아 보여 주세요."));
        assertThat(region).isInstanceOf(List.class);
        assertThat(mapTools.nearMapIds()).isEmpty();
    }

    @Test
    @DisplayName("지도 범위를 모르는데 nearMap으로 부르면 조회하지 않고 지역이 있을 때와 없을 때 할 일을 알린다.")
    void findPlaces_nearMapWithoutBounds_notice() {
        // when
        Object res = tools.findPlaces("HADONG", null, null, null, null, null, true);

        // then
        assertThat(res).isEqualTo(new ToolNotice(
                "지금 보는 지도 범위를 알 수 없어요. 여행 지역이 정해졌으면 nearMap 없이 그 지역 전체에서 다시 찾고, 지역 전체에서 골랐다고 말하세요. "
                        + "지역이 없으면 지금 보는 곳을 알 수 없다고 말하고 지역별 대표 장소를 찾아 보여 주세요."));
        org.mockito.Mockito.verifyNoInteractions(recommendation);
    }
}
