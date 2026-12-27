package travel_agency.pick_trip.domain.dami.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.BDDMockito.given;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.verifyNoMoreInteractions;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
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
import travel_agency.pick_trip.domain.dami.closed.DamiClosedDays;
import travel_agency.pick_trip.domain.dami.closed.TripPeriod;
import travel_agency.pick_trip.domain.dami.service.DamiTools.PlaceDetail;
import travel_agency.pick_trip.domain.dami.service.DamiTools.PlaceHit;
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
    private final DamiClosedDays closedDays = mock(DamiClosedDays.class);
    private DamiTools tools;

    /** UTC 로는 12월 25일이지만 서울은 이미 26일이다. */
    private static final Clock CLOCK = Clock.fixed(Instant.parse("2026-12-25T16:00:00Z"), ZoneOffset.UTC);
    private static final TripPeriod TRIP = new TripPeriod(LocalDate.of(2027, 1, 4), 2);

    private static final ToolNotice LIMIT = new ToolNotice("도구 호출 한도에 닿았어요. 지금까지의 정보로 답하세요.");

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
    @SuppressWarnings("unchecked")
    void findPlaces_keywordFilters() {
        given(recommendation.recommend(any(Region.class), any(), any())).willReturn(List.of(item("1")));

        Object res = tools.findPlaces("HADONG", "녹차", "nature", List.of("WITH_CHILD", "bogus"), List.of("9"), 3,
                null, null, null);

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
        Object res = tools.findPlaces("HADONG", null, null, List.of("WITH_CHILD"), null, null, null, null, null);

        // then
        assertThat((List<PlaceHit>) res).extracting(PlaceHit::walkingLevel).containsExactly("HARD", null);
    }

    @Test
    void findPlaces_unknownRegion_notice() {
        assertThat(tools.findPlaces("서울", null, null, null, null, null, null, null, null))
                .isEqualTo(new ToolNotice("지원하지 않는 지역이에요. [지역과 장소]에 적힌 지원 지역의 id로 다시 찾으세요."));
        verify(recommendation, times(0)).recommend(any(Region.class), any(), any());
    }

    @Test
    @DisplayName("모르는 category는 조용히 무시하지 않고 쓸 수 있는 값을 알려 준다.")
    void findPlaces_unknownCategory_noticeWithValidValues() {
        // when
        Object res = tools.findPlaces("HADONG", null, "카페", null, null, null, null, null, null);

        // then
        assertThat(res).isEqualTo(new ToolNotice("모르는 category예요. "
                + "[FOOD, FESTIVAL, ATTRACTION, CULTURE, NATURE, EXPERIENCE] 중 하나로 다시 부르거나 category를 빼세요."));
        verify(recommendation, times(0)).recommend(any(Region.class), any(), any());
    }

    @Test
    void findPlaces_sizeCappedAt12() {
        given(recommendation.recommend(any(Region.class), any(), any())).willReturn(List.of());

        tools.findPlaces("HADONG", null, null, null, null, 99, false, null, null);
        tools.findPlaces("HADONG", null, null, null, null, null, null, null, null);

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
    @SuppressWarnings("unchecked")
    @DisplayName("찾은 장소마다 소개글 앞부분을 알려 주고, 소개글이 없으면 비운다.")
    void findPlaces_includesAbout() {
        // given
        var seowon = new ContentSummaryResponse("1", "영주 소수서원", 12, "영주시", null, 36.9, 128.5,
                ContentCategory.CULTURE, "1542년에 세운 사당이 시초이다. " + "가".repeat(DamiTools.MAX_ABOUT) + "다.",
                false, "YEONGJU", null);
        given(recommendation.recommend(any(Region.class), any(), any())).willReturn(List.of(
                new RecommendedItem(seowon, Priority.PREFERRED, "이유"), item("2")));

        // when
        Object res = tools.findPlaces("YEONGJU", null, null, null, null, null, null, null, null);

        // then
        assertThat((List<PlaceHit>) res).extracting(PlaceHit::about)
                .containsExactly("1542년에 세운 사당이 시초이다.", null);
    }

    @Test
    @DisplayName("장소 하나를 물으면 소개글을 더 길게 알려 준다.")
    void getPlaceDetail_includesLongerAbout() {
        // given
        String second = "나".repeat(DamiTools.MAX_ABOUT) + "다.";
        var c = TravelContent.builder().sourceContentId("1").contentTypeId("12").title("영주 소수서원")
                .region(Region.YEONGJU).category(ContentCategory.CULTURE).address("영주시")
                .summary("1542년에 세운 사당이 시초이다. " + second + " " + "다".repeat(DamiTools.MAX_DETAIL_ABOUT))
                .build();
        given(details.findById("1")).willReturn(Optional.of(ContentDetail.builder().build()));
        given(contents.findById("1")).willReturn(Optional.of(c));
        given(traits.findTraits(Set.of("1"))).willReturn(java.util.Map.of());

        // when
        PlaceDetail res = (PlaceDetail) tools.getPlaceDetail("1");

        // then
        assertThat(res.about()).isEqualTo("1542년에 세운 사당이 시초이다. " + second);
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
                .isEqualTo(LIMIT);
        verify(details, times(6)).findById("x");
    }

    @Test
    void findPlaces_sanitizesInputs() {
        given(recommendation.recommend(any(Region.class), any(), any())).willReturn(List.of());

        Object res = tools.findPlaces("HADONG", null, " ", null, java.util.Arrays.asList("9", null, " ", " 8 "), -3,
                null, null, null);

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
            assertThat(tools.getPlaceDetail("x")).isNotEqualTo(LIMIT);
        }
        assertThat(tools.getPlaceDetail("x")).isEqualTo(LIMIT);
        assertThat(tools.getPlaceDetail("x")).isEqualTo(LIMIT);

        assertThatThrownBy(() -> tools.findPlaces("HADONG", null, null, null, null, null, null, null, null))
                .isInstanceOf(DamiToolLimitExceededException.class);
        verify(recommendation, times(0)).recommend(any(Region.class), any(), any());
    }

    @Test
    void callAfterTurnDeadline_throwsTurnTimeout() {
        var now = java.time.Instant.parse("2026-12-12T03:00:00Z");
        var clock = java.time.Clock.fixed(now, java.time.ZoneOffset.UTC);
        var onTime = new DamiTools(recommendation, details, contents, traits, 6, clock, now, null, null, null);
        var late = new DamiTools(recommendation, details, contents, traits, 6, clock, now.minusMillis(1), null,
                null, null);

        assertThat(onTime.getPlaceDetail("x")).isNotEqualTo(LIMIT);
        assertThatThrownBy(() -> late.getPlaceDetail("x")).isInstanceOf(DamiTurnTimeoutException.class);
        assertThatThrownBy(() -> late.findPlaces("HADONG", null, null, null, null, null, null, null, null))
                .isInstanceOf(DamiTurnTimeoutException.class);
        verify(recommendation, times(0)).recommend(any(Region.class), any(), any());
    }

    private DamiTools mapTools() {
        return new DamiTools(recommendation, details, contents, traits, 6, java.time.Clock.systemUTC(),
                java.time.Instant.MAX, BOUNDS, null, null);
    }

    @Test
    @SuppressWarnings("unchecked")
    @DisplayName("nearMap이면 지역 값과 상관없이 지도 범위에서 찾고, 나머지 조건은 그대로 넘기며 찾은 id를 기억한다.")
    void findPlaces_nearMap_searchesBoundsAndRemembersIds() {
        // given
        var mapTools = mapTools();
        given(recommendation.recommend(any(MapBounds.class), any(), any())).willReturn(List.of(item("1"), item("2")));

        // when
        Object res = mapTools.findPlaces(null, "녹차", "nature", List.of("WITH_CHILD"), List.of("9"), 3, true,
                null, null);
        Object unknownRegion = mapTools.findPlaces("서울", null, null, null, null, null, true, null, null);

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
        Object nearMap = mapTools.findPlaces("HADONG", null, null, null, null, null, true, null, null);
        Object region = mapTools.findPlaces("HADONG", null, null, null, null, null, false, null, null);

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
        Object res = tools.findPlaces("HADONG", null, null, null, null, null, true, null, null);

        // then
        assertThat(res).isEqualTo(new ToolNotice(
                "지금 보는 지도 범위를 알 수 없어요. 여행 지역이 정해졌으면 nearMap 없이 그 지역 전체에서 다시 찾고, 지역 전체에서 골랐다고 말하세요. "
                        + "지역이 없으면 지금 보는 곳을 알 수 없다고 말하고 지역별 대표 장소를 찾아 보여 주세요."));
        org.mockito.Mockito.verifyNoInteractions(recommendation);
    }

    private DamiTools closedTools(TripPeriod period, MapBounds bounds) {
        return new DamiTools(recommendation, details, contents, traits, 6, CLOCK, Instant.MAX, bounds,
                closedDays, period);
    }

    private static TravelContent place(String id) {
        return TravelContent.builder().sourceContentId(id).contentTypeId("12").title("차밭" + id)
                .region(Region.HADONG).category(ContentCategory.NATURE).address("하동군").build();
    }

    private RecommendationCriteria regionCriteria() {
        var crit = ArgumentCaptor.forClass(RecommendationCriteria.class);
        verify(recommendation).recommend(any(Region.class), crit.capture(), any());
        return crit.getValue();
    }

    private void searchDates(TripPeriod trip, String startDate, Integer nights) {
        closedTools(trip, null).findPlaces("HADONG", null, null, null, null, null, null, startDate, nights);
    }

    @Test
    @DisplayName("여행 내내 쉬는 곳은 모델이 뺀 곳과 합쳐, 결과 개수를 자르기 전에 뺀다.")
    void findPlaces_excludesClosedThroughout() {
        // given
        given(contents.findByRegionAndDataStatus(Region.HADONG, DataStatus.ACTIVE))
                .willReturn(List.of(place("9"), place("1")));
        given(closedDays.closedThroughout(List.of("9", "1"), TRIP)).willReturn(Set.of("9"));

        // when
        closedTools(TRIP, null).findPlaces("HADONG", null, null, null, List.of("3"), null, null, null, null);

        // then
        assertThat(regionCriteria().excludeContentIds()).containsExactlyInAnyOrder("3", "9");
    }

    @Test
    @DisplayName("메시지에서 새로 말한 날짜가 여행 기간보다 먼저다.")
    void findPlaces_datesInMessage_overrideTrip() {
        // when
        searchDates(TRIP, "2027-01-11", 1);

        // then
        verify(closedDays).closedThroughout(any(), eq(new TripPeriod(LocalDate.of(2027, 1, 11), 1)));
    }

    @Test
    @DisplayName("새 시작일이 틀렸거나 지난 날이면 예전 시작일로 거르지 않는다.")
    void findPlaces_unusableDate_doesNotCheck() {
        // when
        searchDates(TRIP, "내일", null);
        searchDates(TRIP, "내일", 1);
        searchDates(TRIP, "2026-12-25", null);
        searchDates(TRIP, "2026-12-25", 1);

        // then
        verifyNoInteractions(closedDays);
    }

    @Test
    @DisplayName("시작일이 비었거나 박 수가 0~30 밖이면 말하지 않은 것으로 보고 여행 기간을 쓴다.")
    void findPlaces_outOfRange_usesTripPeriod() {
        // when
        searchDates(TRIP, " ", null);
        searchDates(TRIP, null, -1);
        searchDates(TRIP, null, 31);

        // then
        verify(closedDays, times(3)).closedThroughout(any(), eq(TRIP));
    }

    @Test
    @DisplayName("오늘과 30박은 쓸 수 있고, 박 수만 말하면 여행 시작일에 붙인다.")
    void findPlaces_boundaryValues_override() {
        // when
        searchDates(TRIP, "2026-12-26", 30);
        searchDates(TRIP, null, 0);

        // then
        verify(closedDays).closedThroughout(any(), eq(new TripPeriod(LocalDate.of(2026, 12, 26), 30)));
        verify(closedDays).closedThroughout(any(), eq(new TripPeriod(TRIP.startDate(), 0)));
    }

    @Test
    @DisplayName("시작일만 말하면 여행의 박 수를 쓰고, 그것도 모르면 휴무를 따지지 않는다.")
    void findPlaces_onlyStartDate_usesTripNights() {
        // when
        searchDates(TRIP, "2027-01-11", null);
        searchDates(null, "2027-01-18", null);

        // then
        verify(closedDays).closedThroughout(any(), eq(new TripPeriod(LocalDate.of(2027, 1, 11), 2)));
        verifyNoMoreInteractions(closedDays);
    }

    @Test
    @DisplayName("여행 기간을 모르면 휴무를 따지지 않는다.")
    void findPlaces_withoutPeriod_doesNotCheck() {
        // when
        searchDates(null, null, 2);

        // then
        verifyNoInteractions(closedDays, contents);
    }

    @Test
    @DisplayName("nearMap이면 지도 범위 안의 장소로 휴무를 따진다.")
    void findPlaces_nearMap_checksPlacesInBounds() {
        // given
        given(contents.findByDataStatusAndLatitudeBetweenAndLongitudeBetween(DataStatus.ACTIVE,
                BOUNDS.south(), BOUNDS.north(), BOUNDS.west(), BOUNDS.east())).willReturn(List.of(place("7")));
        given(closedDays.closedThroughout(List.of("7"), TRIP)).willReturn(Set.of("7"));

        // when
        closedTools(TRIP, BOUNDS).findPlaces(null, null, null, null, null, null, true, null, null);

        // then
        var crit = ArgumentCaptor.forClass(RecommendationCriteria.class);
        verify(recommendation).recommend(eq(BOUNDS), crit.capture(), any());
        assertThat(crit.getValue().excludeContentIds()).containsExactly("7");
    }

    @Test
    @DisplayName("휴무 확인에 실패해도 거르지 않고 추천한다.")
    @SuppressWarnings("unchecked")
    void findPlaces_closedLookupFails_recommendsWithoutFilter() {
        // given
        given(closedDays.closedThroughout(any(), any())).willThrow(new IllegalStateException("db"));
        given(recommendation.recommend(any(Region.class), any(), any())).willReturn(List.of(item("1")));

        // when
        Object res = closedTools(TRIP, null)
                .findPlaces("HADONG", null, null, null, List.of("3"), null, null, null, null);

        // then
        assertThat((List<PlaceHit>) res).extracting(PlaceHit::contentId).containsExactly("1");
        assertThat(regionCriteria().excludeContentIds()).containsExactly("3");
    }

    @Test
    @DisplayName("이번 턴에 부른 도구 수를 센다.")
    void callCount_countsToolCalls() {
        // given
        assertThat(tools.callCount()).isZero();

        // when
        tools.getPlaceDetail("x");
        tools.getPlaceDetail(null);

        // then
        assertThat(tools.callCount()).isEqualTo(2);
    }

    /** 휴무를 뺀 검색은 비고, 빼지 않은 검색은 found 를 준다. */
    private static List<RecommendedItem> unlessClosed(RecommendationCriteria criteria, List<RecommendedItem> found) {
        return criteria.excludeContentIds().contains("9") ? List.of() : found;
    }

    private void closeNinth() {
        given(closedDays.closedThroughout(any(), any())).willReturn(Set.of("9"));
    }

    @Test
    @DisplayName("이름으로 찾은 곳이 여행 내내 쉬면 없다고 하지 않고 세 곳까지 쉰다고 알린다.")
    void findPlaces_keywordAllClosed_noticeNamesClosed() {
        // given
        closeNinth();
        given(recommendation.recommend(any(Region.class), any(), any())).willAnswer(inv ->
                unlessClosed(inv.getArgument(1), List.of(item("9"), item("8"), item("7"), item("6"))));
        var closedTools = closedTools(TRIP, null);

        // when
        Object res = closedTools.findPlaces("HADONG", "녹차", null, null, List.of("3"), null, null, null, null);

        // then
        assertThat(res).isEqualTo(new ToolNotice("\"녹차9\", \"녹차8\", \"녹차7\" 장소는 여행 날짜에 모두 쉬어요. "
                + "없다고 하지 말고 그 날짜에 쉰다고 말하세요. 다른 곳을 권하려면 keyword 없이 다시 찾으세요."));
        var crit = ArgumentCaptor.forClass(RecommendationCriteria.class);
        verify(recommendation, times(2)).recommend(eq(Region.HADONG), crit.capture(), eq("녹차"));
        assertThat(crit.getValue().excludeContentIds()).containsExactly("3");
        assertThat(closedTools.callCount()).isEqualTo(1);
    }

    @Test
    @DisplayName("지도에서 이름으로 찾은 곳이 모두 쉬어도 쉰다고 알리고, 지도에서 찾은 id로 세지 않는다.")
    void findPlaces_nearMapKeywordAllClosed_notice() {
        // given
        closeNinth();
        given(recommendation.recommend(any(MapBounds.class), any(), any())).willAnswer(inv ->
                unlessClosed(inv.getArgument(1), List.of(item("9"))));
        var closedTools = closedTools(TRIP, BOUNDS);

        // when
        Object res = closedTools.findPlaces(null, "녹차", null, null, null, null, true, null, null);

        // then
        assertThat(res).isEqualTo(new ToolNotice("\"녹차9\" 장소는 여행 날짜에 모두 쉬어요. "
                + "없다고 하지 말고 그 날짜에 쉰다고 말하세요. 다른 곳을 권하려면 keyword 없이 다시 찾으세요."));
        assertThat(closedTools.nearMapIds()).isEmpty();
        assertThat(closedTools.callCount()).isEqualTo(1);
    }

    @Test
    @DisplayName("이름에 맞는 곳이 아예 없으면 빈 결과를 그대로 돌려준다.")
    void findPlaces_keywordMatchesNothing_emptyList() {
        // given
        closeNinth();
        given(recommendation.recommend(any(Region.class), any(), any())).willReturn(List.of());

        // when
        Object res = closedTools(TRIP, null)
                .findPlaces("HADONG", "없는곳", null, null, null, null, null, null, null);

        // then
        assertThat(res).isEqualTo(List.of());
    }

    @Test
    @DisplayName("키워드 없이 찾아 비면 다시 찾지 않는다.")
    void findPlaces_withoutKeyword_doesNotSearchAgain() {
        // given
        closeNinth();
        given(recommendation.recommend(any(Region.class), any(), any())).willReturn(List.of());

        // when
        Object res = closedTools(TRIP, null)
                .findPlaces("HADONG", " ", null, null, null, null, null, null, null);

        // then
        assertThat(res).isEqualTo(List.of());
        verify(recommendation).recommend(any(Region.class), any(), any());
    }

    @Test
    @SuppressWarnings("unchecked")
    @DisplayName("STORE로 찾으면 키워드와 개수에 상관없이 그 지역 매장을 모두 준다.")
    void findPlaces_store_returnsStores() {
        // given
        given(recommendation.recommendStores(any(Region.class), any())).willReturn(List.of(item("1"), item("2")));

        // when
        Object res = tools.findPlaces("YEONGJU", "화장품", " store ", null, List.of("9"), 1, null, null, null);

        // then
        assertThat((List<PlaceHit>) res).extracting(PlaceHit::contentId).containsExactly("1", "2");
        var crit = ArgumentCaptor.forClass(RecommendationCriteria.class);
        verify(recommendation).recommendStores(org.mockito.ArgumentMatchers.eq(Region.YEONGJU), crit.capture());
        assertThat(crit.getValue().size()).isEqualTo(12);
        assertThat(crit.getValue().category()).isNull();
        assertThat(crit.getValue().excludeContentIds()).containsExactly("9");
        verify(recommendation, times(0)).recommend(any(Region.class), any(), any());
    }

    @Test
    @SuppressWarnings("unchecked")
    @DisplayName("지금 보는 지도 안에서도 STORE로 찾는다.")
    void findPlaces_storeNearMap_searchesBounds() {
        // given
        given(recommendation.recommendStores(any(MapBounds.class), any())).willReturn(List.of(item("1")));

        // when
        Object res = mapTools().findPlaces(null, null, "STORE", null, null, null, true, null, null);

        // then
        assertThat((List<PlaceHit>) res).extracting(PlaceHit::contentId).containsExactly("1");
        verify(recommendation).recommendStores(org.mockito.ArgumentMatchers.eq(BOUNDS), any());
    }

    @Test
    @DisplayName("찾은 매장이 여행 날짜에 모두 쉬면 없다고 하지 않고 쉰다고 알린다.")
    void findPlaces_storeClosed_notice() {
        // given
        var datedTools = new DamiTools(recommendation, details, contents, traits, 6, CLOCK, Instant.MAX, null,
                closedDays, TRIP);
        given(closedDays.closedThroughout(any(), any())).willReturn(Set.of("9"));
        given(recommendation.recommendStores(any(Region.class), any())).willAnswer(call -> {
            var excluded = call.<RecommendationCriteria>getArgument(1).excludeContentIds();
            return excluded.contains("9") ? List.of() : List.of(item("9"));
        });

        // when
        Object res = datedTools.findPlaces("YEONGJU", null, "STORE", null, null, null, null, null, null);

        // then
        assertThat(((ToolNotice) res).notice()).startsWith("\"녹차9\" 장소는 여행 날짜에 모두 쉬어요.");
    }
}
