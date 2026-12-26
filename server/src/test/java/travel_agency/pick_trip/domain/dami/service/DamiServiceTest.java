package travel_agency.pick_trip.domain.dami.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.BDDMockito.given;
import static org.mockito.BDDMockito.willAnswer;
import static org.mockito.BDDMockito.willThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import travel_agency.pick_trip.domain.basket.entity.Priority;
import travel_agency.pick_trip.domain.basket.entity.TravelCondition;
import travel_agency.pick_trip.domain.content.entity.ContentCategory;
import travel_agency.pick_trip.domain.content.entity.DataStatus;
import travel_agency.pick_trip.domain.content.entity.TravelContent;
import travel_agency.pick_trip.domain.content.repository.ContentDetailRepository;
import travel_agency.pick_trip.domain.content.repository.TravelContentRepository;
import travel_agency.pick_trip.domain.content.service.ContentSummaries;
import travel_agency.pick_trip.domain.content.service.ContentTraitService;
import travel_agency.pick_trip.domain.dami.closed.DamiClosedDays;
import travel_agency.pick_trip.domain.dami.dto.request.DamiBasketItem;
import travel_agency.pick_trip.domain.dami.dto.request.DamiMapView;
import travel_agency.pick_trip.domain.dami.dto.request.DamiMessageRequest;
import travel_agency.pick_trip.domain.dami.dto.request.DamiTrip;
import travel_agency.pick_trip.domain.dami.dto.request.DamiTripDate;
import travel_agency.pick_trip.domain.dami.dto.response.DamiAction;
import travel_agency.pick_trip.domain.dami.dto.response.DamiActionType;
import travel_agency.pick_trip.domain.dami.dto.response.DamiCondition;
import travel_agency.pick_trip.domain.dami.dto.response.DamiMessageResponse;
import travel_agency.pick_trip.domain.dami.dto.response.DamiMissing;
import travel_agency.pick_trip.domain.dami.dto.response.DamiMood;
import travel_agency.pick_trip.domain.dami.dto.response.DamiPlace;
import travel_agency.pick_trip.domain.dami.ui.DamiUiAssembler;
import travel_agency.pick_trip.domain.itinerary.scheduling.TravelMode;
import travel_agency.pick_trip.domain.recommendation.dto.response.RecommendedItem;
import travel_agency.pick_trip.domain.recommendation.service.MapBounds;
import travel_agency.pick_trip.domain.recommendation.service.RecommendationService;
import travel_agency.pick_trip.domain.region.Region;
import travel_agency.pick_trip.gloal.error.ErrorCode;
import travel_agency.pick_trip.gloal.error.exception.DamiException;
import travel_agency.pick_trip.infra.ai.dami.DamiAiClient;
import travel_agency.pick_trip.infra.ai.dami.DamiModelReply;
import travel_agency.pick_trip.infra.ai.dami.DamiModelReply.ModelAction;
import travel_agency.pick_trip.infra.ai.dami.DamiModelReply.ModelCondition;
import travel_agency.pick_trip.infra.ai.dami.DamiModelReply.ModelPlace;
import travel_agency.pick_trip.infra.ai.dami.DamiModelReply.ModelUiBlock;

class DamiServiceTest {

    private static final UUID USER_ID = UUID.randomUUID();

    private static final LocalDate TODAY = LocalDate.of(2026, 12, 12);
    private static final Clock CLOCK = Clock.fixed(Instant.parse("2026-12-12T03:00:00Z"), ZoneId.of("Asia/Seoul"));

    private final DamiAiClient aiClient = mock(DamiAiClient.class);
    private final DamiActionValidator validator = mock(DamiActionValidator.class);
    private final DamiUsageLimiter limiter = mock(DamiUsageLimiter.class);
    private final TravelContentRepository contents = mock(TravelContentRepository.class);
    private final DamiUiAssembler uiAssembler = mock(DamiUiAssembler.class);
    private final RecommendationService recommendation = mock(RecommendationService.class);
    private final DamiClosedDays closedDays = mock(DamiClosedDays.class);
    private DamiService service;

    @BeforeEach
    void setUp() {
        service = new DamiService(aiClient, validator, limiter, contents, recommendation,
                mock(ContentDetailRepository.class), mock(ContentTraitService.class), uiAssembler, closedDays, true,
                Duration.ofSeconds(45), CLOCK);
        given(validator.validate(any(), any(), any())).willReturn(List.of());
    }

    private static DamiMessageRequest request(LocalDate today, String... basketIds) {
        var basket = java.util.Arrays.stream(basketIds).map(id -> new DamiBasketItem(id, id, null, null)).toList();
        return new DamiMessageRequest("안녕", List.of(), new DamiTrip("HADONG", null, null, null, null, null, basket), today);
    }

    private static DamiMessageRequest catalogRequest() {
        return new DamiMessageRequest("안녕", List.of(), new DamiTrip("HADONG", null, null, null, null, null, List.of()),
                TODAY, List.of(DamiUiAssembler.CATALOG_ID));
    }

    private static Map<String, Object> surface(String... components) {
        List<Map<String, Object>> list = new java.util.ArrayList<>();
        list.add(Map.of("id", "root", "component", "Stack"));
        for (int i = 0; i < components.length; i++) {
            list.add(Map.of("id", "c" + (i + 1), "component", components[i]));
        }
        return Map.of("version", "1.0", "createSurface", Map.of("surfaceId", "dami-1",
                "catalogId", DamiUiAssembler.CATALOG_ID, "components", list));
    }

    private static DamiModelReply reply(List<ModelPlace> places, List<ModelAction> actions, List<String> suggestions) {
        return new DamiModelReply("안녕하세요!", DamiMood.happy, places, actions, suggestions);
    }

    private static TravelContent content(String id, DataStatus status) {
        return TravelContent.builder().sourceContentId(id).title("장소" + id).region(Region.HADONG)
                .category(ContentCategory.NATURE).contentTypeId("12").latitude(35.0).longitude(127.0)
                .dataStatus(status).build();
    }

    @Test
    void reply_unknownPlaceIds_droppedFromCards() {
        given(aiClient.reply(any(), any(), anyBoolean(), any())).willReturn(reply(List.of(
                new ModelPlace("2", "둘"), new ModelPlace("fake", "가짜"), new ModelPlace("3", "비활성"),
                new ModelPlace("1", "하나")), List.of(), List.of()));
        given(contents.findAllById(anyList())).willReturn(List.of(
                content("1", DataStatus.ACTIVE), content("2", DataStatus.ACTIVE), content("3", DataStatus.INACTIVE)));

        DamiMessageResponse res = service.reply(request(TODAY), USER_ID, null);

        assertThat(res.places()).extracting(p -> p.content().contentId()).containsExactly("2", "1");
        assertThat(res.places()).extracting(p -> p.reason()).containsExactly("둘", "하나");
    }

    @Test
    void reply_cardsDeduplicatedAndCappedAtTwelve() {
        List<ModelPlace> places = new java.util.ArrayList<>();
        places.add(new ModelPlace("1", "처음"));
        places.add(new ModelPlace("1", "중복"));
        List<TravelContent> found = new java.util.ArrayList<>();
        for (int i = 1; i <= 15; i++) {
            if (i > 1) {
                places.add(new ModelPlace(String.valueOf(i), "이유" + i));
            }
            found.add(content(String.valueOf(i), DataStatus.ACTIVE));
        }
        given(aiClient.reply(any(), any(), anyBoolean(), any())).willReturn(reply(places, List.of(), List.of()));
        given(contents.findAllById(anyList())).willReturn(found);

        DamiMessageResponse res = service.reply(request(TODAY), USER_ID, null);

        assertThat(res.places()).hasSize(12);
        assertThat(res.places()).extracting(p -> p.content().contentId())
                .containsExactly("1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12");
        assertThat(res.places().get(0).reason()).isEqualTo("처음");
    }

    @Test
    void reply_guestWithoutDeviceId_throwsBeforeCallingModel() {
        assertThatThrownBy(() -> service.reply(request(TODAY), null, null))
                .extracting("errorCode").isEqualTo(ErrorCode.DAMI_DEVICE_ID_REQUIRED);
        assertThatThrownBy(() -> service.reply(request(TODAY), null, " "))
                .isInstanceOf(DamiException.class)
                .extracting("errorCode").isEqualTo(ErrorCode.DAMI_DEVICE_ID_REQUIRED);
        assertThatThrownBy(() -> service.reply(request(TODAY), null, "x".repeat(65)))
                .extracting("errorCode").isEqualTo(ErrorCode.DAMI_DEVICE_ID_REQUIRED);

        verifyNoInteractions(limiter, aiClient);
    }

    @Test
    void reply_limitExceeded_doesNotCallModel() {
        willThrow(new DamiException(ErrorCode.DAMI_RATE_LIMITED)).given(limiter).acquire("d:device-1");

        assertThatThrownBy(() -> service.reply(request(TODAY), null, "device-1"))
                .extracting("errorCode").isEqualTo(ErrorCode.DAMI_RATE_LIMITED);

        verifyNoInteractions(aiClient);
    }

    @Test
    void reply_userKey_usesUserId() {
        given(aiClient.reply(any(), any(), anyBoolean(), any())).willReturn(reply(null, null, null));

        service.reply(request(TODAY), USER_ID, null);

        verify(limiter).acquire("u:" + USER_ID);
    }

    @Test
    void reply_computesMissingFromValidatedActions() {
        var proposed = List.of(new DamiAction(DamiActionType.ADD_PLACES, null, null, null, null, null, null,
                List.of("2", "fake"), null, null, null));
        var validated = List.of(new DamiAction(DamiActionType.ADD_PLACES, null, null, null, null, null, null,
                List.of("2"), null, null, null));
        var modelActions = List.of(new ModelAction(DamiActionType.ADD_PLACES, null, null, null, null, null, null,
                List.of("2", "fake"), null, null, null));
        given(aiClient.reply(any(), any(), anyBoolean(), any())).willReturn(reply(List.of(), modelActions, List.of()));
        given(validator.validate(eq(proposed), any(), eq(TODAY))).willReturn(validated);

        DamiMessageResponse res = service.reply(request(TODAY, "1"), USER_ID, null);

        assertThat(res.actions()).isEqualTo(validated);
        // 바구니 1 + 검증된 ADD 1 = 2곳이라 PLACES는 빠지고, 날짜만 남는다.
        assertThat(res.missing()).containsExactly(DamiMissing.TRIP_DATE);
        assertThat(res.readyToPlan()).isFalse();
    }

    @Test
    void reply_trimsSuggestionsToThree() {
        given(aiClient.reply(any(), any(), anyBoolean(), any())).willReturn(reply(List.of(), List.of(), List.of("a", "b", "c", "d")));

        assertThat(service.reply(request(TODAY), USER_ID, null).suggestions()).containsExactly("a", "b", "c");
    }

    @Test
    void reply_unknownCompanion_actionDroppedBeforeValidation() {
        var modelActions = List.of(
                new ModelAction(DamiActionType.SET_COMPANION, null, null, null, "FRIENDS", null, null, null, null, null, null),
                new ModelAction(DamiActionType.SET_TRIP_DATE, null, TODAY.toString(), "1", null, null, null, null, null, null, null));
        given(aiClient.reply(any(), any(), anyBoolean(), any())).willReturn(reply(List.of(), modelActions, List.of()));

        service.reply(request(TODAY), USER_ID, null);

        verify(validator).validate(eq(List.of(
                new DamiAction(DamiActionType.SET_TRIP_DATE, null, TODAY, 1, null, null, null, null, null, null, null))), any(), any());
    }

    @Test
    void reply_toolsCarryTurnDeadline() {
        service = new DamiService(aiClient, validator, limiter, contents, mock(RecommendationService.class),
                mock(ContentDetailRepository.class), mock(ContentTraitService.class), uiAssembler, closedDays, true,
                Duration.ofSeconds(-1), CLOCK);
        given(aiClient.reply(any(), any(), anyBoolean(), any())).willReturn(reply(null, null, null));

        service.reply(request(TODAY), USER_ID, null);

        ArgumentCaptor<DamiTools> tools = ArgumentCaptor.forClass(DamiTools.class);
        verify(aiClient).reply(any(), tools.capture(), anyBoolean(), any());
        assertThatThrownBy(() -> tools.getValue().listRegions()).isInstanceOf(DamiTurnTimeoutException.class);
    }

    @Test
    void reply_suggestionsStrippedAndDistinct() {
        given(aiClient.reply(any(), any(), anyBoolean(), any())).willReturn(
                reply(List.of(), List.of(), List.of(" a ", "a", " ", "b\n", "b", "c", "d")));

        assertThat(service.reply(request(TODAY), USER_ID, null).suggestions()).containsExactly("a", "b", "c");
    }

    @Test
    void reply_nullCardReason_emptyString() {
        given(aiClient.reply(any(), any(), anyBoolean(), any())).willReturn(reply(List.of(new ModelPlace("1", null)), List.of(), List.of()));
        given(contents.findAllById(anyList())).willReturn(List.of(content("1", DataStatus.ACTIVE)));

        assertThat(service.reply(request(TODAY), USER_ID, null).places()).extracting(p -> p.reason())
                .containsExactly("");
    }

    @Test
    void reply_nullMood_neutral() {
        given(aiClient.reply(any(), any(), anyBoolean(), any())).willReturn(new DamiModelReply("네", null, null, null, null));

        DamiMessageResponse res = service.reply(request(TODAY), USER_ID, null);

        assertThat(res.mood()).isEqualTo(DamiMood.neutral);
        assertThat(res.places()).isEmpty();
        assertThat(res.suggestions()).isEmpty();
    }

    @Test
    void reply_blankText_throwsProviderFailed() {
        given(aiClient.reply(any(), any(), anyBoolean(), any())).willReturn(new DamiModelReply(" ", DamiMood.happy, null, null, null));

        assertThatThrownBy(() -> service.reply(request(TODAY), USER_ID, null))
                .extracting("errorCode").isEqualTo(ErrorCode.DAMI_PROVIDER_FAILED);
    }

    @Test
    void reply_farTodayReplacedWithServerDate() {
        given(aiClient.reply(any(), any(), anyBoolean(), any())).willReturn(reply(null, null, null));

        service.reply(request(LocalDate.of(2020, 1, 1)), USER_ID, null);

        ArgumentCaptor<DamiMessageRequest> sent = ArgumentCaptor.forClass(DamiMessageRequest.class);
        verify(aiClient).reply(sent.capture(), any(), anyBoolean(), any());
        assertThat(sent.getValue().today()).isEqualTo(TODAY);
        verify(validator).validate(any(), any(), eq(TODAY));
    }

    @Test
    void reply_todayWithinOneDay_kept() {
        given(aiClient.reply(any(), any(), anyBoolean(), any())).willReturn(reply(null, null, null));
        LocalDate tomorrow = TODAY.plusDays(1);

        service.reply(request(tomorrow), USER_ID, null);

        verify(validator).validate(any(), any(), eq(tomorrow));
    }

    @Test
    void reply_oldClient_noUiAndAssemblerNotCalled() {
        given(aiClient.reply(any(), any(), anyBoolean(), any())).willReturn(reply(null, null, List.of("a")));

        DamiMessageResponse res = service.reply(request(TODAY), USER_ID, null);

        verify(aiClient).reply(any(), any(), eq(false), any());
        verifyNoInteractions(uiAssembler);
        assertThat(res.a2ui()).isEmpty();
        assertThat(res.suggestions()).containsExactly("a");
    }

    @Test
    void reply_uiDisabled_noSurfaceAndSuggestionsKept() {
        service = new DamiService(aiClient, validator, limiter, contents, mock(RecommendationService.class),
                mock(ContentDetailRepository.class), mock(ContentTraitService.class), uiAssembler, closedDays, false,
                Duration.ofSeconds(45), CLOCK);
        given(aiClient.reply(any(), any(), anyBoolean(), any())).willReturn(reply(null, null, List.of("a", "b")));

        DamiMessageResponse res = service.reply(catalogRequest(), USER_ID, null);

        verify(aiClient).reply(any(), any(), eq(false), any());
        verify(uiAssembler, never()).assemble(any(), any(), any(DamiTripState.class), any(), any());
        assertThat(res.a2ui()).isEmpty();
        assertThat(res.suggestions()).containsExactly("a", "b");
    }

    @Test
    void reply_supportedClient_passesUiAndReturnsSurface() {
        var blocks = List.of(new ModelUiBlock("DatePicker", null, null, null, null));
        given(aiClient.reply(any(), any(), anyBoolean(), any())).willReturn(
                new DamiModelReply("안녕하세요!", DamiMood.happy, null, null, List.of("a"), blocks));
        List<Map<String, Object>> a2ui = List.of(surface("DatePicker"));
        given(uiAssembler.assemble(eq(blocks), any(), any(DamiTripState.class), any(), any())).willReturn(a2ui);

        DamiMessageResponse res = service.reply(catalogRequest(), USER_ID, null);

        verify(aiClient).reply(any(), any(), eq(true), any());
        assertThat(res.a2ui()).isEqualTo(a2ui);
        assertThat(res.suggestions()).containsExactly("a");
    }

    @Test
    void reply_supportedClient_assemblerGetsResponsePlacesActionsTripAndReadiness() {
        var blocks = List.of(new ModelUiBlock("DatePicker", null, null, null, null));
        var modelActions = List.of(new ModelAction(DamiActionType.ADD_PLACES, null, null, null, null, null, null,
                List.of("1"), null, null, null));
        var validated = List.of(new DamiAction(DamiActionType.ADD_PLACES, null, null, null, null, null, null,
                List.of("1"), null, null, null));
        given(aiClient.reply(any(), any(), anyBoolean(), any())).willReturn(new DamiModelReply("안녕하세요!", DamiMood.happy,
                List.of(new ModelPlace("1", "하나")), modelActions, List.of("a"), blocks));
        given(contents.findAllById(anyList())).willReturn(List.of(content("1", DataStatus.ACTIVE)));
        given(validator.validate(any(), any(), any())).willReturn(validated);
        given(uiAssembler.assemble(any(), any(), any(DamiTripState.class), any(), any())).willReturn(List.of(surface("DatePicker")));
        DamiMessageRequest req = catalogRequest();

        DamiMessageResponse res = service.reply(req, USER_ID, null);

        ArgumentCaptor<List<DamiPlace>> places = ArgumentCaptor.captor();
        ArgumentCaptor<DamiTripState> state = ArgumentCaptor.forClass(DamiTripState.class);
        ArgumentCaptor<DamiReadiness.Result> readiness = ArgumentCaptor.forClass(DamiReadiness.Result.class);
        verify(uiAssembler).assemble(eq(blocks), places.capture(), state.capture(), readiness.capture(), any());
        assertThat(res.places()).hasSize(1);
        assertThat(places.getValue()).isEqualTo(res.places());
        assertThat(res.actions()).isEqualTo(validated);
        assertThat(state.getValue()).isEqualTo(DamiTripState.of(req.trip(), validated, null));
        assertThat(readiness.getValue()).isNotNull();
        assertThat(readiness.getValue().readyToPlan()).isEqualTo(res.readyToPlan());
        assertThat(readiness.getValue().missing()).isEqualTo(res.missing());
    }

    @Test
    void reply_assemblerThrows_keepsTurnWithEmptyA2ui() {
        var validated = List.of(new DamiAction(DamiActionType.ADD_PLACES, null, null, null, null, null, null,
                List.of("1"), null, null, null));
        var blocks = List.of(new ModelUiBlock("PlaceCompare", null, null, null, null));
        given(aiClient.reply(any(), any(), anyBoolean(), any())).willReturn(new DamiModelReply("안녕하세요!", DamiMood.happy,
                List.of(new ModelPlace("1", "하나")), List.of(), List.of("a", "b"), blocks));
        given(contents.findAllById(anyList())).willReturn(List.of(content("1", DataStatus.ACTIVE)));
        given(validator.validate(any(), any(), any())).willReturn(validated);
        given(uiAssembler.assemble(any(), any(), any(DamiTripState.class), any(), any()))
                .willThrow(new IllegalStateException("db down"));

        DamiMessageResponse res = service.reply(catalogRequest(), USER_ID, null);

        assertThat(res.text()).isEqualTo("안녕하세요!");
        assertThat(res.mood()).isEqualTo(DamiMood.happy);
        assertThat(res.places()).extracting(p -> p.content().contentId()).containsExactly("1");
        assertThat(res.actions()).isEqualTo(validated);
        assertThat(res.suggestions()).containsExactly("다른 곳도 볼래", "a", "b");
        assertThat(res.a2ui()).isEmpty();
    }

    @Test
    void reply_assemblerReturnsNull_emptyA2ui() {
        given(aiClient.reply(any(), any(), anyBoolean(), any())).willReturn(reply(null, null, List.of("a")));
        given(uiAssembler.assemble(any(), any(), any(DamiTripState.class), any(), any())).willReturn(null);

        DamiMessageResponse res = service.reply(catalogRequest(), USER_ID, null);

        assertThat(res.a2ui()).isNotNull().isEmpty();
        assertThat(res.suggestions()).containsExactly("a");
    }

    @Test
    void reply_farTodayReplaced_keepsSupportedCatalogIds() {
        given(aiClient.reply(any(), any(), anyBoolean(), any())).willReturn(reply(null, null, null));
        DamiMessageRequest req = new DamiMessageRequest("안녕", List.of(),
                new DamiTrip("HADONG", null, null, null, null, null, List.of()), LocalDate.of(2020, 1, 1),
                List.of(DamiUiAssembler.CATALOG_ID));

        service.reply(req, USER_ID, null);

        ArgumentCaptor<DamiMessageRequest> sent = ArgumentCaptor.forClass(DamiMessageRequest.class);
        verify(aiClient).reply(sent.capture(), any(), eq(true), any());
        assertThat(sent.getValue().today()).isEqualTo(TODAY);
        assertThat(sent.getValue().supportedCatalogIds()).containsExactly(DamiUiAssembler.CATALOG_ID);
    }

    @Test
    void reply_askDamiSurvives_clearsSuggestions() {
        given(aiClient.reply(any(), any(), anyBoolean(), any())).willReturn(reply(null, null, List.of("a", "b")));
        given(uiAssembler.assemble(any(), any(), any(DamiTripState.class), any(), any()))
                .willReturn(List.of(surface("DatePicker", "AskDami")));

        assertThat(service.reply(catalogRequest(), USER_ID, null).suggestions()).isEmpty();

        given(uiAssembler.assemble(any(), any(), any(DamiTripState.class), any(), any()))
                .willReturn(List.of(surface("DatePicker", "PrimaryButton")));

        assertThat(service.reply(catalogRequest(), USER_ID, null).suggestions()).containsExactly("a", "b");
    }

    private static final DamiMapView MAP_VIEW = new DamiMapView(35.0, 127.6, 35.2, 127.8);

    private static DamiMessageRequest mapRequest(DamiTrip trip, DamiMapView mapView, LocalDate today) {
        return new DamiMessageRequest("이 근처 어때?", List.of(), trip, today, null, mapView);
    }

    private static DamiTrip tripWith(TravelCondition companion, String companionNote) {
        return new DamiTrip("HADONG", null, companion, null, null, null, List.of(), companionNote);
    }

    private static DamiAction setCompanion(TravelCondition companion) {
        return new DamiAction(DamiActionType.SET_COMPANION, null, null, null, companion, null, null, null, null, null,
                null);
    }

    private static DamiModelReply noteReply(String companionNote, ModelCondition... conditions) {
        return new DamiModelReply("네!", DamiMood.happy, List.of(new ModelPlace("1", "")), List.of(), List.of(), null, companionNote,
                java.util.Arrays.asList(conditions));
    }

    /** 모델이 지도 범위로 장소를 찾은 뒤 답한 것처럼 도구를 부르고 답한다. */
    private void answerAfterNearMap(List<String> found, List<ModelPlace> places) {
        given(recommendation.recommend(any(MapBounds.class), any(), any())).willReturn(found.stream()
                .map(id -> new RecommendedItem(ContentSummaries.fromEntity(content(id, DataStatus.ACTIVE)).orElseThrow(),
                        Priority.PREFERRED, "이유")).toList());
        willAnswer(inv -> {
            inv.<DamiTools>getArgument(1).findPlaces(null, null, null, null, null, null, true, null, null);
            return reply(places, List.of(), List.of());
        }).given(aiClient).reply(any(), any(), anyBoolean(), any());
    }

    @Test
    @DisplayName("답의 장소가 모두 지도 범위 안에서 찾은 것이면 MAP_AREA, 지도 밖 장소가 섞이면 REGION이다.")
    void reply_conditions_mapAreaOrRegion() {
        // given
        given(contents.findAllById(anyList())).willReturn(List.of(
                content("1", DataStatus.ACTIVE), content("2", DataStatus.ACTIVE)));
        DamiMessageRequest req = mapRequest(tripWith(null, null), MAP_VIEW, TODAY);

        // when
        answerAfterNearMap(List.of("1", "2"), List.of(new ModelPlace("2", ""), new ModelPlace("1", "")));
        DamiMessageResponse inMap = service.reply(req, USER_ID, null);
        answerAfterNearMap(List.of("1"), List.of(new ModelPlace("2", ""), new ModelPlace("1", "")));
        DamiMessageResponse outOfMap = service.reply(req, USER_ID, null);
        answerAfterNearMap(List.of("1"), List.of());
        DamiMessageResponse noPlaces = service.reply(req, USER_ID, null);

        // then
        assertThat(inMap.conditions()).containsExactly(DamiCondition.MAP_AREA);
        assertThat(outOfMap.conditions()).containsExactly(DamiCondition.REGION);
        assertThat(noPlaces.conditions()).isEmpty();
    }

    @Test
    @DisplayName("지역이 정해지지 않았거나 답의 장소가 다른 지역이면 REGION을 넣지 않는다.")
    void reply_conditions_regionOnlyWhenPlacesInTripRegion() {
        // given
        given(aiClient.reply(any(), any(), anyBoolean(), any()))
                .willReturn(reply(List.of(new ModelPlace("1", "")), List.of(), List.of()));
        given(contents.findAllById(anyList())).willReturn(List.of(content("1", DataStatus.ACTIVE)));

        // when & then
        for (String region : java.util.Arrays.asList(null, "", "BUSAN", "YEONGJU")) {
            DamiTrip trip = new DamiTrip(region, null, null, null, null, null, List.of());
            assertThat(service.reply(mapRequest(trip, null, TODAY), USER_ID, null).conditions()).as("region=%s", region)
                    .isEmpty();
        }
        assertThat(service.reply(request(TODAY), USER_ID, null).conditions()).containsExactly(DamiCondition.REGION);
    }

    @Test
    @DisplayName("모델이 고른 조건은 action 적용 뒤 값이 있는 것만 화면 순서로 남긴다.")
    void reply_conditions_keepOnlyThoseWithValue() {
        // given
        given(aiClient.reply(any(), any(), anyBoolean(), any())).willReturn(noteReply("", ModelCondition.STYLES,
                ModelCondition.TRAVEL_MODES, null, ModelCondition.COMPANION, ModelCondition.TRIP_DATE,
                ModelCondition.COMPANION));
        given(contents.findAllById(anyList())).willReturn(List.of(content("1", DataStatus.ACTIVE)));
        DamiTrip full = new DamiTrip("HADONG", new DamiTripDate(TODAY, 1), null,
                List.of(TravelCondition.LESS_WALKING), List.of(TravelMode.CAR), null, List.of(), "친구들과");
        DamiTrip empty = new DamiTrip("HADONG", null, null, List.of(), List.of(), null, List.of(), " ");

        // when & then
        assertThat(service.reply(mapRequest(full, null, TODAY), USER_ID, null).conditions()).containsExactly(
                DamiCondition.REGION, DamiCondition.TRIP_DATE, DamiCondition.COMPANION, DamiCondition.TRAVEL_MODES, DamiCondition.STYLES);
        assertThat(service.reply(mapRequest(empty, null, TODAY), USER_ID, null).conditions())
                .containsExactly(DamiCondition.REGION);
        given(validator.validate(any(), any(), any())).willReturn(List.of(setCompanion(TravelCondition.WITH_CHILD)));
        assertThat(service.reply(mapRequest(empty, null, TODAY), USER_ID, null).conditions())
                .containsExactly(DamiCondition.REGION, DamiCondition.COMPANION);
        given(validator.validate(any(), any(), any())).willReturn(List.of(setCompanion(null)));
        assertThat(service.reply(mapRequest(full, null, TODAY), USER_ID, null).conditions())
                .doesNotContain(DamiCondition.COMPANION);

        // 장소를 고르지 않은 답에는 모델이 적었어도 조건이 없다.
        given(contents.findAllById(anyList())).willReturn(List.of());
        assertThat(service.reply(mapRequest(full, null, TODAY), USER_ID, null).conditions()).isEmpty();
    }

    @Test
    @DisplayName("동행 말은 고른 동행이 없을 때만 돌려주고, 20자를 넘거나 줄바꿈이 있으면 비운다.")
    void reply_companionNote_onlyWithoutCompanion() {
        // given
        DamiMessageRequest none = mapRequest(tripWith(null, null), null, TODAY);
        DamiMessageRequest child = mapRequest(tripWith(TravelCondition.WITH_CHILD, null), null, TODAY);
        given(aiClient.reply(any(), any(), anyBoolean(), any())).willReturn(noteReply(" 친구들과 "));

        // when & then
        assertThat(service.reply(none, USER_ID, null).companionNote()).isEqualTo("친구들과");
        assertThat(service.reply(child, USER_ID, null).companionNote()).isNull();
        given(validator.validate(any(), any(), any())).willReturn(List.of(setCompanion(TravelCondition.WHOLE_FAMILY)));
        assertThat(service.reply(none, USER_ID, null).companionNote()).isNull();
        // 저장된 동행을 지우면서 새 동행을 말한 턴이다.
        given(validator.validate(any(), any(), any())).willReturn(List.of(setCompanion(null)));
        assertThat(service.reply(child, USER_ID, null).companionNote()).isEqualTo("친구들과");

        given(validator.validate(any(), any(), any())).willReturn(List.of());
        for (String bad : java.util.Arrays.asList(null, "", " ", "친".repeat(21), "친구\n들과")) {
            given(aiClient.reply(any(), any(), anyBoolean(), any())).willReturn(noteReply(bad));
            assertThat(service.reply(none, USER_ID, null).companionNote()).as("note=%s", bad).isNull();
        }
    }

    @Test
    @DisplayName("이번 답이나 요청에서 알게 된 동행 말을 부품 조립에 넘긴다.")
    void reply_companionNote_reachesAssembler() {
        // given
        given(uiAssembler.assemble(any(), any(), any(DamiTripState.class), any(), any())).willReturn(List.of());
        given(aiClient.reply(any(), any(), anyBoolean(), any())).willReturn(noteReply("친구들과"));

        // when
        service.reply(catalogRequest(), USER_ID, null);

        // then
        ArgumentCaptor<DamiTripState> state = ArgumentCaptor.forClass(DamiTripState.class);
        verify(uiAssembler).assemble(any(), any(), state.capture(), any(), any());
        assertThat(state.getValue().companionNote()).isEqualTo("친구들과");
    }

    @Test
    @DisplayName("날짜를 서버 날짜로 바꿔도 지도 범위와 동행 말이 그대로 모델에 간다.")
    void reply_farTodayReplaced_keepsMapViewAndCompanionNote() {
        // given
        given(aiClient.reply(any(), any(), anyBoolean(), any())).willReturn(reply(null, null, null));

        // when
        service.reply(mapRequest(tripWith(null, "친구들과"), MAP_VIEW, LocalDate.of(2020, 1, 1)), USER_ID, null);

        // then
        ArgumentCaptor<DamiMessageRequest> sent = ArgumentCaptor.forClass(DamiMessageRequest.class);
        verify(aiClient).reply(sent.capture(), any(), anyBoolean(), any());
        assertThat(sent.getValue().today()).isEqualTo(TODAY);
        assertThat(sent.getValue().mapView()).isEqualTo(MAP_VIEW);
        assertThat(sent.getValue().trip().companionNote()).isEqualTo("친구들과");
    }

    @Test
    @DisplayName("쓸 수 없는 지도 범위는 없는 것으로 보고 정상 답한다.")
    void reply_unusableMapView_treatedAsNone() {
        // given
        given(aiClient.reply(any(), any(), anyBoolean(), any())).willReturn(reply(null, null, null));

        // when
        DamiMessageResponse res = service.reply(
                mapRequest(tripWith(null, null), new DamiMapView(35.2, 127.6, 35.0, 127.8), TODAY), USER_ID, null);

        // then
        ArgumentCaptor<DamiMessageRequest> sent = ArgumentCaptor.forClass(DamiMessageRequest.class);
        ArgumentCaptor<DamiTools> tools = ArgumentCaptor.forClass(DamiTools.class);
        verify(aiClient).reply(sent.capture(), tools.capture(), anyBoolean(), any());
        assertThat(res.text()).isEqualTo("안녕하세요!");
        assertThat(sent.getValue().mapView()).isNull();
        assertThat(tools.getValue().findPlaces(null, null, null, null, null, null, true, null, null))
                .isInstanceOf(DamiTools.ToolNotice.class);
        verifyNoInteractions(recommendation);
    }
}
