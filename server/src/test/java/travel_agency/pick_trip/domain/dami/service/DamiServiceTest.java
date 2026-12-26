package travel_agency.pick_trip.domain.dami.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.tuple;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.BDDMockito.given;
import static org.mockito.BDDMockito.willAnswer;
import static org.mockito.BDDMockito.willThrow;
import static org.mockito.Mockito.atLeastOnce;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Arrays;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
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
import travel_agency.pick_trip.domain.dami.closed.DamiClosedDays.PlaceDays;
import travel_agency.pick_trip.domain.dami.closed.DamiClosedDays.Status;
import travel_agency.pick_trip.domain.dami.closed.DamiClosedNotice;
import travel_agency.pick_trip.domain.dami.closed.TripPeriod;
import travel_agency.pick_trip.domain.dami.dto.request.DamiBasketItem;
import travel_agency.pick_trip.domain.dami.dto.request.DamiHistoryTurn;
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
import travel_agency.pick_trip.domain.dami.dto.response.DamiStep;
import travel_agency.pick_trip.domain.dami.ui.DamiUiAssembler;
import travel_agency.pick_trip.domain.itinerary.scheduling.TravelMode;
import travel_agency.pick_trip.domain.recommendation.dto.response.RecommendedItem;
import travel_agency.pick_trip.domain.recommendation.service.MapBounds;
import travel_agency.pick_trip.domain.recommendation.service.RecommendationCriteria;
import travel_agency.pick_trip.domain.recommendation.service.RecommendationService;
import travel_agency.pick_trip.domain.region.Region;
import travel_agency.pick_trip.gloal.error.ErrorCode;
import travel_agency.pick_trip.gloal.error.exception.DamiException;
import travel_agency.pick_trip.infra.ai.dami.DamiAiClient;
import travel_agency.pick_trip.infra.ai.dami.DamiAiClient.ClosedInfo;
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
        assertThat(res.suggestions()).containsExactly("a", "b");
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

    // --- 단계와 휴무 ---

    private static final LocalDate START = LocalDate.of(2027, 1, 11);
    private static final TripPeriod PERIOD = new TripPeriod(START, 1);
    private static final String TOLD = "장소1은 1월 11일과 12일 모두 쉬어요. 비슷한 곳으로 바꿀까요?";
    private static final String SWAP_FAILED = "그곳은 지금 담을 수 없어요. 다른 곳을 찾아볼까요?";

    private static DamiTrip tripOf(LocalDate startDate, String... basketIds) {
        return new DamiTrip("HADONG", startDate == null ? null : new DamiTripDate(startDate, 1), null, null, null, null,
                Arrays.stream(basketIds).map(id -> new DamiBasketItem(id, null, null, null)).toList());
    }

    private static DamiHistoryTurn said(String dami) {
        return new DamiHistoryTurn("질문", dami, List.of());
    }

    private static ModelAction modelAction(DamiActionType type, String... contentIds) {
        return new ModelAction(type, null, null, null, null, null, null, List.of(contentIds), null, null, null);
    }

    private static ModelAction modelDate(String startDate, String nights) {
        return new ModelAction(DamiActionType.SET_TRIP_DATE, null, startDate, nights, null, null, null, null, null,
                null, null);
    }

    private static DamiAction places(DamiActionType type, String... contentIds) {
        return new DamiAction(type, null, null, null, null, null, null, List.of(contentIds), null, null, null);
    }

    private static DamiAction date(LocalDate startDate, int nights) {
        return new DamiAction(DamiActionType.SET_TRIP_DATE, null, startDate, nights, null, null, null, null, null, null,
                null);
    }

    /** 모델이 이렇게 답한다. 장소와 부품은 이름만 적는다. */
    private void modelSays(String text, List<String> placeIds, List<ModelAction> actions, List<String> suggestions,
                           String... parts) {
        given(aiClient.reply(any(), any(), anyBoolean(), any())).willReturn(new DamiModelReply(text, DamiMood.happy,
                placeIds.stream().map(id -> new ModelPlace(id, "이유")).toList(), actions, suggestions,
                Arrays.stream(parts).map(part -> new ModelUiBlock(part, null, null, null, null)).toList()));
        // 이름이 Y로 시작하는 곳만 영주에 있다.
        given(contents.findAllById(anyList())).willAnswer(inv -> inv.<List<String>>getArgument(0).stream()
                .map(id -> TravelContent.builder().sourceContentId(id).title("장소" + id)
                        .region(id.startsWith("Y") ? Region.YEONGJU : Region.HADONG).category(ContentCategory.NATURE)
                        .contentTypeId("12").latitude(35.0).longitude(127.0).dataStatus(DataStatus.ACTIVE).build())
                .toList());
    }

    private void modelSays(String text, String... parts) {
        modelSays(text, List.of(), List.of(), List.of(), parts);
    }

    /** 이 기간에 내내 쉬는 곳. 다른 기간에는 모두 연다. */
    private void closedDuring(TripPeriod period, String... ids) {
        Set<String> closed = Set.of(ids);
        given(closedDays.check(any(), any())).willAnswer(inv -> inv.<Collection<String>>getArgument(0).stream()
                .map(id -> new PlaceDays(id, "장소" + id, period.equals(inv.getArgument(1)) && closed.contains(id)
                        ? Status.ALL_CLOSED : Status.OPEN, List.of(), null)).toList());
        given(closedDays.closedThroughout(any(), any())).willAnswer(inv -> inv.<Collection<String>>getArgument(0)
                .stream().filter(id -> period.equals(inv.getArgument(1)) && closed.contains(id))
                .collect(Collectors.toSet()));
    }

    private DamiMessageResponse send(String message, DamiTrip trip, DamiHistoryTurn... history) {
        return service.reply(new DamiMessageRequest(message, List.of(history), trip, TODAY,
                List.of(DamiUiAssembler.CATALOG_ID)), USER_ID, null);
    }

    private record Assembled(List<String> parts, List<String> placeIds, DamiUiAssembler.StepUi stepUi) {}

    /** 부품 조립에 마지막으로 넘긴 값. */
    private Assembled assembled() {
        ArgumentCaptor<List<ModelUiBlock>> blocks = ArgumentCaptor.captor();
        ArgumentCaptor<List<DamiPlace>> cards = ArgumentCaptor.captor();
        ArgumentCaptor<DamiUiAssembler.StepUi> stepUi = ArgumentCaptor.forClass(DamiUiAssembler.StepUi.class);
        verify(uiAssembler, atLeastOnce()).assemble(blocks.capture(), cards.capture(), any(DamiTripState.class), any(),
                stepUi.capture());
        return new Assembled(blocks.getValue().stream().map(ModelUiBlock::component).toList(),
                ids(cards.getValue()), stepUi.getValue());
    }

    private static List<String> ids(List<DamiPlace> places) {
        return places.stream().map(p -> p.content().contentId()).toList();
    }

    @Test
    @DisplayName("요청의 날짜와 바구니로 계산한 휴무를 모델에 넘기고, 날짜나 바구니가 없으면 넘기지 않는다.")
    void reply_closedInfo_passedToModel() {
        // given
        closedDuring(PERIOD, "1");
        modelSays(TOLD);

        // when
        send("안녕", tripOf(START, "1", "2"));
        send("안녕", tripOf(null, "1", "2"));
        send("안녕", tripOf(START));

        // then
        ArgumentCaptor<ClosedInfo> closed = ArgumentCaptor.forClass(ClosedInfo.class);
        verify(aiClient, times(3)).reply(any(), any(), anyBoolean(), closed.capture());
        assertThat(closed.getAllValues().get(0).period()).isEqualTo(PERIOD);
        assertThat(closed.getAllValues().get(0).places()).extracting(PlaceDays::contentId, PlaceDays::status)
                .containsExactly(tuple("1", Status.ALL_CLOSED), tuple("2", Status.OPEN));
        assertThat(closed.getAllValues().get(1).places()).isEmpty();
        assertThat(closed.getAllValues().get(2).places()).isEmpty();
    }

    @Test
    @DisplayName("도구에도 같은 기간을 줘 여행 내내 쉬는 곳을 찾지 않게 한다.")
    void reply_tools_excludeClosedPlaces() {
        // given
        closedDuring(PERIOD, "9");
        given(contents.findByRegionAndDataStatus(Region.HADONG, DataStatus.ACTIVE))
                .willReturn(List.of(content("8", DataStatus.ACTIVE), content("9", DataStatus.ACTIVE)));
        willAnswer(inv -> {
            inv.<DamiTools>getArgument(1).findPlaces("HADONG", null, null, null, null, null, null, null, null);
            return reply(null, null, null);
        }).given(aiClient).reply(any(), any(), anyBoolean(), any());

        // when
        send("안녕", tripOf(START));

        // then
        ArgumentCaptor<RecommendationCriteria> criteria = ArgumentCaptor.forClass(RecommendationCriteria.class);
        verify(recommendation).recommend(eq(Region.HADONG), criteria.capture(), any());
        assertThat(criteria.getValue().excludeContentIds()).containsExactly("9");
    }

    @Test
    @DisplayName("정하는 말을 받으면 모델이 달력을 빠뜨려도 하나 넣는다.")
    void reply_decidePhrase_addsMissingDatePicker() {
        // given
        modelSays("좋아요. 언제 출발하세요?");

        // when
        DamiMessageResponse res = send("담은 곳으로 정할게", tripOf(null, "1", "2"));

        // then
        assertThat(res.step()).isEqualTo(DamiStep.DATE);
        assertThat(assembled().parts()).containsExactly("DatePicker");
        assertThat(assembled().stepUi().step()).isEqualTo(DamiStep.DATE);
        assertThat(assembled().stepUi().dateChange()).isFalse();
    }

    @Test
    @DisplayName("날짜를 바꾸겠다고 하면 달력이 하나 있고 날짜 바꾸기로 조립한다.")
    void reply_dateChangePhrase_addsMissingDatePicker() {
        // given
        DamiTrip trip = tripOf(START, "1", "2");

        for (String[] parts : List.of(new String[] {}, new String[] {"DatePicker"})) {
            modelSays("언제로 옮길까요?", parts);

            // when
            DamiMessageResponse res = send("날짜를 바꿀래", trip);

            // then
            assertThat(res.step()).isEqualTo(DamiStep.DATE);
            assertThat(assembled().parts()).containsExactly("DatePicker");
            assertThat(assembled().stepUi().dateChange()).isTrue();
        }
    }

    @Test
    @DisplayName("날짜 단계와 일정 단계의 답에는 장소와 조건이 없다.")
    void reply_dateAndPlanSteps_clearPlaces() {
        // given
        modelSays("좋아요.", List.of("1"), List.of(), List.of(), "PlaceCard");

        // when
        DamiMessageResponse date = send("담은 곳으로 정할게", tripOf(null, "1", "2"));
        DamiMessageResponse plan = send("담은 곳으로 정할게", tripOf(START, "1", "2"));

        // then
        assertThat(date.step()).isEqualTo(DamiStep.DATE);
        assertThat(plan.step()).isEqualTo(DamiStep.PLAN);
        assertThat(List.of(date, plan)).allSatisfy(res -> {
            assertThat(res.places()).isEmpty();
            assertThat(res.conditions()).isEmpty();
        });
        assertThat(assembled().placeIds()).isEmpty();
    }

    @Test
    @DisplayName("휴무 단계에서는 여행 내내 쉬는 추천을 뺀다.")
    void reply_closedStep_dropsClosedPlaces() {
        // given
        closedDuring(PERIOD, "1", "8");
        modelSays(TOLD, List.of("8", "9"), List.of(), List.of(), "PlaceCard");

        // when
        DamiMessageResponse res = send("안녕", tripOf(START, "1", "2"));

        // then
        assertThat(res.step()).isEqualTo(DamiStep.CLOSED);
        assertThat(ids(res.places())).containsExactly("9");
        assertThat(assembled().placeIds()).containsExactly("9");
    }

    @Test
    @DisplayName("이번에 정한 날짜에 쉬는 곳을 모델이 알리지 않았으면 답을 휴무 안내로 바꾼다.")
    void reply_unannouncedClosed_replacesTextWhenDateChanged() {
        // given
        closedDuring(PERIOD, "1", "2");
        // 하나만 알린 답도 통째로 바뀌므로 안내에는 두 곳이 모두 있어야 한다.
        for (String text : List.of("좋아요! 이대로 일정을 만들까요?", TOLD)) {
            modelSays(text, List.of(), List.of(modelDate("2027-01-11", "1")), List.of("주차 돼?"), "PlanPreview");
            given(validator.validate(any(), any(), any())).willReturn(List.of(date(START, 1)));

            // when
            DamiMessageResponse res = send("1월 11일", tripOf(null, "1", "2", "3"));

            // then
            assertThat(res.text()).isEqualTo(DamiClosedNotice.text(List.of("장소1", "장소2"), PERIOD));
            assertThat(res.mood()).isEqualTo(DamiMood.sad);
            assertThat(res.step()).isEqualTo(DamiStep.CLOSED);
        }
    }

    @Test
    @DisplayName("이번에 담은 곳이 쉬는데 모델이 알리지 않았으면 답을 휴무 안내로 바꾼다.")
    void reply_unannouncedClosed_replacesTextWhenBasketChanged() {
        // given
        closedDuring(PERIOD, "1");
        modelSays("담았어요!", List.of(), List.of(modelAction(DamiActionType.ADD_PLACES, "1")), List.of());
        given(validator.validate(any(), any(), any())).willReturn(List.of(places(DamiActionType.ADD_PLACES, "1")));

        // when
        DamiMessageResponse res = send("장소1 담아 줘", tripOf(START, "2", "3"));

        // then
        assertThat(res.text()).isEqualTo(DamiClosedNotice.text(List.of("장소1"), PERIOD));
        assertThat(res.mood()).isEqualTo(DamiMood.sad);
        assertThat(res.step()).isEqualTo(DamiStep.CLOSED);
    }

    @Test
    @DisplayName("날짜와 바구니가 그대로면 모델 말 뒤에 아직 알리지 않은 곳만 덧붙인다.")
    void reply_unannouncedClosed_appendsOtherwise() {
        // given
        closedDuring(PERIOD, "1", "2");
        modelSays("주차할 수 있어요.");

        // when
        DamiMessageResponse none = send("주차 돼?", tripOf(START, "1", "2"));
        DamiMessageResponse one = send("주차 돼?", tripOf(START, "1", "2"), said(TOLD));

        // then
        assertThat(none.text())
                .isEqualTo("주차할 수 있어요.\n" + DamiClosedNotice.text(List.of("장소1", "장소2"), PERIOD));
        assertThat(none.mood()).isEqualTo(DamiMood.happy);
        assertThat(none.step()).isEqualTo(DamiStep.CLOSED);
        assertThat(one.text()).isEqualTo("주차할 수 있어요.\n" + DamiClosedNotice.text(List.of("장소2"), PERIOD));
    }

    @Test
    @DisplayName("모델이 이번 답이나 지난 답에서 같은 기간으로 알렸으면 말을 그대로 둔다.")
    void reply_announcedClosed_keepsText() {
        // given
        closedDuring(PERIOD, "1");
        DamiTrip trip = tripOf(START, "1", "2");

        // when
        modelSays(TOLD);
        DamiMessageResponse now = send("안녕", trip);
        modelSays("어느 곳으로 바꿀까요?");
        DamiMessageResponse before = send("비슷한 곳으로 바꿔 줘", trip, said(TOLD));

        // then
        assertThat(now.text()).isEqualTo(TOLD);
        assertThat(before.text()).isEqualTo("어느 곳으로 바꿀까요?");
        assertThat(List.of(now, before)).allSatisfy(res -> {
            assertThat(res.mood()).isEqualTo(DamiMood.happy);
            assertThat(res.step()).isEqualTo(DamiStep.CLOSED);
        });
    }

    @Test
    @DisplayName("박 수가 바뀌면 지난 기간으로 알린 곳도 새 기간으로 다시 알린다.")
    void reply_nightsChanged_tellsAgain() {
        // given
        TripPeriod longer = new TripPeriod(START, 2);
        closedDuring(longer, "1");
        modelSays("하루 늘렸어요!", List.of(), List.of(modelDate("2027-01-11", "2")), List.of());
        given(validator.validate(any(), any(), any())).willReturn(List.of(date(START, 2)));

        // when
        DamiMessageResponse res = send("하루 더 있을래", tripOf(START, "1", "2"), said(TOLD),
                said(DamiClosedNotice.KEEP_TEXT));

        // then
        assertThat(res.text()).isEqualTo(DamiClosedNotice.text(List.of("장소1"), longer));
        assertThat(res.step()).isEqualTo(DamiStep.CLOSED);
    }

    @Test
    @DisplayName("휴무 단계의 칩은 바꿀 곳을 추천했는지에 따라 정해진다.")
    void reply_closedStep_suggestions() {
        // given
        closedDuring(PERIOD, "1");
        DamiTrip trip = tripOf(START, "1", "2");

        // when
        modelSays(TOLD, List.of(), List.of(), List.of("주차 돼?"));
        DamiMessageResponse none = send("안녕", trip);
        modelSays(TOLD, List.of("9"), List.of(), List.of("주차 돼?"));
        DamiMessageResponse recommended = send("안녕", trip);
        // 이미 담은 곳을 다시 보여 준 것은 바꿀 곳을 추천한 것이 아니다.
        modelSays(TOLD, List.of("2"), List.of(), List.of("주차 돼?"));
        DamiMessageResponse shownAgain = send("안녕", trip);

        // then
        assertThat(none.suggestions()).containsExactly("비슷한 곳으로 바꿔 줘", "날짜를 바꿀래", "그대로 둘래");
        assertThat(recommended.suggestions()).containsExactly("날짜를 바꿀래", "그대로 둘래");
        assertThat(shownAgain.suggestions()).hasSize(3);
    }

    @Test
    @DisplayName("알린 뒤에 그대로 두겠다고 하면 정해진 문장으로 시작하고 일정 단계로 간다.")
    void reply_keepMessage_prefixesTextAndGoesToPlan() {
        // given
        closedDuring(PERIOD, "1");
        DamiTrip trip = tripOf(START, "1", "2");
        String kept = DamiClosedNotice.KEEP_TEXT + " 이대로 일정을 만들까요?";

        // 모델이 그 문장을 이미 썼어도 한 번만 넣고, 추천이나 달력이 섞여도 일정 단계다.
        for (String text : List.of("이대로 일정을 만들까요?", kept)) {
            for (List<String> recommended : List.of(List.<String>of(), List.of("9"))) {
                for (String part : List.of("PlanPreview", "DatePicker")) {
                    modelSays(text, recommended, List.of(), List.of(), part);

                    // when
                    DamiMessageResponse res = send(" 그대로 둘래. ", trip, said(TOLD));

                    // then
                    assertThat(res.text()).isEqualTo(kept);
                    assertThat(res.step()).isEqualTo(DamiStep.PLAN);
                    assertThat(res.places()).isEmpty();
                }
            }
        }
    }

    @Test
    @DisplayName("알린 적이 없으면 그대로 두겠다고 해도 먼저 알리고 휴무 단계에 머문다.")
    void reply_keepMessageWithoutNotice_tellsFirst() {
        // given
        closedDuring(PERIOD, "1");
        DamiTrip trip = tripOf(START, "1", "2");
        String notice = DamiClosedNotice.text(List.of("장소1"), PERIOD);

        // when
        modelSays("네, 알겠어요.");
        DamiMessageResponse plain = send("그대로 둘래", trip);
        // 이 문장이 답에 남으면 다음 턴에 그대로 두기로 한 것으로 읽힌다.
        modelSays(DamiClosedNotice.KEEP_TEXT + " 이대로 일정을 만들까요?");
        DamiMessageResponse saidKeep = send("그대로 둘래", trip);
        modelSays("이대로 일정을 만들까요?");
        DamiMessageResponse next = send("주차 돼?", trip, said(saidKeep.text()));

        // then
        assertThat(plain.text()).isEqualTo("네, 알겠어요.\n" + notice);
        assertThat(saidKeep.text()).isEqualTo(notice);
        assertThat(List.of(plain, saidKeep, next)).extracting(DamiMessageResponse::step).containsOnly(DamiStep.CLOSED);
    }

    @Test
    @DisplayName("그대로 두기로 하지 않았는데 모델이 그렇게 말하면 그 문장을 빼 다음 턴이 잘못 읽지 않게 한다.")
    void reply_keepTextWithoutKeeping_removed() {
        // given
        closedDuring(PERIOD, "1");
        DamiTrip trip = tripOf(START, "1", "2");
        String keep = DamiClosedNotice.KEEP_TEXT;

        // when
        modelSays(keep + " 어느 곳으로 바꿀까요?");
        DamiMessageResponse stillClosed = send("비슷한 곳으로 바꿔 줘", trip, said(TOLD));
        modelSays(keep);
        DamiMessageResponse onlyKeep = send("비슷한 곳으로 바꿔 줘", trip, said(TOLD));
        modelSays(keep + " 언제로 옮길까요?", "PlanPreview");
        DamiMessageResponse dateChange = send("날짜를 바꿀래", trip, said(TOLD));
        modelSays("네! " + keep + " 이대로 일정을 만들까요?");
        // 쉬는 곳을 뺐다가 다시 담으면 그때 알려야 한다.
        DamiMessageResponse noneClosed = send("안녕", tripOf(START, "2", "3"), said(TOLD));
        modelSays(TOLD + " " + keep);
        DamiMessageResponse toldNow = send("그대로 둘래", trip);

        // then
        assertThat(stillClosed.text()).isEqualTo("어느 곳으로 바꿀까요?");
        assertThat(onlyKeep.text()).isEqualTo(DamiClosedNotice.text(List.of("장소1"), PERIOD));
        assertThat(dateChange.text()).isEqualTo("언제로 옮길까요?");
        assertThat(noneClosed.text()).isEqualTo("네! 이대로 일정을 만들까요?");
        assertThat(toldNow.text()).isEqualTo(TOLD);
        modelSays("주차할 수 있어요.");
        for (DamiMessageResponse res : List.of(stillClosed, onlyKeep, dateChange, noneClosed, toldNow)) {
            assertThat(send("주차 돼?", trip, said(TOLD), said(res.text())).step()).isEqualTo(DamiStep.CLOSED);
        }
    }

    @Test
    @DisplayName("갈 수 없는 곳이 없으면 그대로 두겠다는 말에 정해진 문장을 붙이지 않는다.")
    void reply_keepMessageWithoutClosed_ignored() {
        // given
        closedDuring(PERIOD);
        modelSays("네, 그대로 둘게요.");

        // when
        DamiMessageResponse res = send("그대로 둘래", tripOf(START, "1", "2"), said(TOLD));

        // then
        assertThat(res.text()).isEqualTo("네, 그대로 둘게요.");
        assertThat(res.step()).isEqualTo(DamiStep.PLAN);
    }

    @Test
    @DisplayName("알린 뒤에 모델이 일정 미리보기를 고르면 그대로 두는 것으로 보고, 날짜나 바구니를 바꾸려 했으면 아니다.")
    void reply_modelPlanPreviewAfterNotice_countsAsKeep() {
        // given
        closedDuring(PERIOD, "1");
        DamiTrip trip = tripOf(START, "1", "2");

        // when
        modelSays("이대로 일정을 만들까요?", "PlanPreview");
        DamiMessageResponse keep = send("그냥 가자", trip, said(TOLD));
        modelSays("담았어요. 이대로 일정을 만들까요?", List.of(), List.of(modelAction(DamiActionType.ADD_PLACES, "3")),
                List.of(), "PlanPreview");
        // 검증에서 버려진 action 도 바꾸려 한 것이다.
        DamiMessageResponse dropped = send("장소3도 담아 줘", trip, said(TOLD));
        given(validator.validate(any(), any(), any())).willReturn(List.of(places(DamiActionType.ADD_PLACES, "3")));
        DamiMessageResponse added = send("장소3도 담아 줘", trip, said(TOLD));

        // then
        assertThat(keep.text()).isEqualTo(DamiClosedNotice.KEEP_TEXT + " 이대로 일정을 만들까요?");
        assertThat(keep.step()).isEqualTo(DamiStep.PLAN);
        assertThat(List.of(dropped, added)).allSatisfy(res -> {
            assertThat(res.text()).isEqualTo("담았어요. 이대로 일정을 만들까요?");
            assertThat(res.step()).isEqualTo(DamiStep.CLOSED);
        });
    }

    @Test
    @DisplayName("이미 그대로 두기로 한 뒤에는 정해진 문장을 되풀이하지 않고 일정 단계에 머문다.")
    void reply_afterKept_doesNotRepeatKeepText() {
        // given
        closedDuring(PERIOD, "1");
        modelSays("10시 출발로 바꿨어요. 이대로 일정을 만들까요?", "PlanPreview");

        // when
        DamiMessageResponse res = send("10시에 출발할래", tripOf(START, "1", "2"), said(TOLD),
                said(DamiClosedNotice.KEEP_TEXT + " 이대로 일정을 만들까요?"));

        // then
        assertThat(res.text()).isEqualTo("10시 출발로 바꿨어요. 이대로 일정을 만들까요?");
        assertThat(res.step()).isEqualTo(DamiStep.PLAN);
    }

    @Test
    @DisplayName("날짜를 바꾸겠다는 답에는 모델이 일정 미리보기를 골라도 그대로 둔다고 말하지 않는다.")
    void reply_dateChangeWithPlanPreview_isNotKeep() {
        // given
        closedDuring(PERIOD, "1");
        modelSays("언제로 옮길까요?", "PlanPreview");

        // when
        DamiMessageResponse res = send("날짜를 바꿀래", tripOf(START, "1", "2"), said(TOLD));

        // then
        assertThat(res.text()).isEqualTo("언제로 옮길까요?");
        assertThat(res.step()).isEqualTo(DamiStep.DATE);
    }

    @Test
    @DisplayName("바꿀 곳을 담지 못하면 그렇게 말하고, 담지 못한 곳은 장소에서도 뺀다.")
    void reply_failedSwap_saysSo() {
        // given
        closedDuring(PERIOD, "1");
        modelSays("바꿨어요!", List.of("9", "8"), List.of(modelAction(DamiActionType.REMOVE_PLACE, "1"),
                modelAction(DamiActionType.ADD_PLACES, "9")), List.of(), "PlanPreview");

        // when
        DamiMessageResponse res = send("장소9로 바꿔 줘", tripOf(START, "1", "2"), said(TOLD));

        // then
        assertThat(res.text()).isEqualTo(SWAP_FAILED);
        assertThat(res.mood()).isEqualTo(DamiMood.sad);
        assertThat(res.step()).isEqualTo(DamiStep.CLOSED);
        assertThat(ids(res.places())).containsExactly("8");
    }

    @Test
    @DisplayName("바꾸기가 됐거나, 이미 바꾼 것을 모델이 되풀이했으면 담을 수 없다고 말하지 않는다.")
    void reply_swapDoneOrRepeated_keepsText() {
        // given
        closedDuring(PERIOD, "1");
        modelSays("바꿨어요!", List.of("9"), List.of(modelAction(DamiActionType.REMOVE_PLACE, "1"),
                modelAction(DamiActionType.ADD_PLACES, "9")), List.of());

        // when
        DamiMessageResponse repeated = send("응", tripOf(START, "9", "2"), said(TOLD));
        given(validator.validate(any(), any(), any())).willReturn(List.of(
                places(DamiActionType.ADD_PLACES, "9"), places(DamiActionType.REMOVE_PLACE, "1")));
        DamiMessageResponse done = send("장소9로 바꿔 줘", tripOf(START, "1", "2"), said(TOLD));

        // then
        assertThat(List.of(repeated, done)).allSatisfy(res -> {
            assertThat(res.text()).isEqualTo("바꿨어요!");
            assertThat(res.step()).isEqualTo(DamiStep.PLAN);
        });
    }

    @Test
    @DisplayName("장소 단계에서 두 곳 이상을 정할 수 있으면 정해진 칩 두 개를 앞에 두고 모델의 제안은 하나만 남긴다.")
    void reply_placesStep_fixedSuggestionsFirst() {
        // given
        List<String> fixed = List.of("이걸로 정할게", "다른 곳도 볼래", "주차 돼?");
        List<String> suggestions = List.of("이걸로 정할게.", "다른 곳도 볼래", "주차 돼?", "맛집은?");

        // when & then
        modelSays("이대로 정할까요?", List.of("1", "2"), List.of(), suggestions);
        assertThat(send("추천해 줘", tripOf(null)).suggestions()).isEqualTo(fixed);
        assertThat(assembled().stepUi().allowAsk()).isFalse();
        // 지역을 정하기 전 바구니가 비어 있으면 다른 지역이라도 한 지역이면 담을 수 있다.
        modelSays("이대로 정할까요?", List.of("Y1", "Y2"), List.of(), suggestions);
        assertThat(send("추천해 줘", tripOf(null)).suggestions()).isEqualTo(fixed);
        modelSays("이대로 정할까요?", List.of("2"), List.of(), suggestions);
        assertThat(send("추천해 줘", tripOf(null, "1")).suggestions()).isEqualTo(fixed);
        modelSays("주차할 수 있어요.", List.of(), List.of(), suggestions);
        assertThat(send("주차 돼?", tripOf(null, "1", "2")).suggestions()).isEqualTo(fixed);
        modelSays("주차할 수 있어요.", List.of(), List.of(), null);
        assertThat(send("주차 돼?", tripOf(null, "1", "2")).suggestions())
                .containsExactly("이걸로 정할게", "다른 곳도 볼래");
    }

    @Test
    @DisplayName("함께 담을 수 있는 곳이 두 곳이 안 되면 모델의 제안을 그대로 쓴다.")
    void reply_placesStep_modelSuggestionsWhenTooFew() {
        // given
        List<String> suggestions = List.of("주차 돼?", "맛집은?");

        // when & then
        modelSays("한 곳 찾았어요.", List.of("1"), List.of(), suggestions);
        assertThat(send("추천해 줘", tripOf(null)).suggestions()).isEqualTo(suggestions);
        assertThat(assembled().stepUi().allowAsk()).isTrue();
        // 이미 담은 곳을 다시 보여 주면 한 곳이다.
        assertThat(send("추천해 줘", tripOf(null, "1")).suggestions()).isEqualTo(suggestions);
        // 두 지역을 섞어 추천했거나 바구니와 지역이 다르면 함께 담을 수 없다.
        modelSays("두 지역을 찾았어요.", List.of("1", "Y1"), List.of(), suggestions);
        assertThat(send("추천해 줘", tripOf(null)).suggestions()).isEqualTo(suggestions);
        modelSays("영주도 있어요.", List.of("Y1", "Y2"), List.of(), suggestions);
        assertThat(send("추천해 줘", tripOf(null, "1")).suggestions()).isEqualTo(suggestions);
    }

    @Test
    @DisplayName("출발일 없이 박 수만 말했으면 조립에 넘기고, 범위를 넘거나 출발일이 있으면 넘기지 않는다.")
    void reply_nightsOnly_passedToAssembler() {
        // given
        DamiTrip trip = tripOf(null, "1", "2");
        Map<ModelAction, Integer> expected = new java.util.HashMap<>();
        expected.put(modelDate(null, "1"), 1);
        expected.put(modelDate(null, "0"), 0);
        expected.put(modelDate(null, "45"), null);
        expected.put(modelDate(null, "-1"), null);
        expected.put(modelDate("2020-01-01", "1"), null);

        expected.forEach((action, nights) -> {
            modelSays("언제 출발하세요?", List.of(), List.of(action), List.of(), "DatePicker");

            // when
            DamiMessageResponse res = send("담은 곳으로 정할게", trip);

            // then
            assertThat(res.step()).isEqualTo(DamiStep.DATE);
            assertThat(assembled().stepUi().askedNights()).as("action=%s", action).isEqualTo(nights);
        });
    }

    @Test
    @DisplayName("부품을 그리지 못하는 예전 앱에도 단계를 알려 준다.")
    void reply_oldAppWithoutCatalog_stillGetsStep() {
        // given
        modelSays("좋아요. 언제 출발하세요?");

        // when
        DamiMessageResponse res = service.reply(new DamiMessageRequest("담은 곳으로 정할게", List.of(),
                tripOf(null, "1", "2"), TODAY), USER_ID, null);

        // then
        assertThat(res.step()).isEqualTo(DamiStep.DATE);
        assertThat(res.a2ui()).isEmpty();
        verifyNoInteractions(uiAssembler);
    }

    @Test
    @DisplayName("휴무 계산이 실패해도 쉬는 곳이 없는 것으로 보고 답한다.")
    void reply_closedCheckFails_stillAnswers() {
        // given
        given(closedDays.check(any(), any())).willThrow(new IllegalStateException("db down"));
        given(closedDays.closedThroughout(any(), any())).willThrow(new IllegalStateException("db down"));
        modelSays("이대로 일정을 만들까요?");

        // when
        DamiMessageResponse res = send("담은 곳으로 정할게", tripOf(START, "1", "2"));

        // then
        assertThat(res.text()).isEqualTo("이대로 일정을 만들까요?");
        assertThat(res.step()).isEqualTo(DamiStep.PLAN);
    }

    @Test
    @ExtendWith(OutputCaptureExtension.class)
    @DisplayName("턴이 끝나면 단계와 도구 호출 수만 로그에 남기고 주고받은 말은 남기지 않는다.")
    void reply_logsStepAndToolCallsOnly(CapturedOutput output) {
        // given
        willAnswer(inv -> {
            inv.<DamiTools>getArgument(1).listRegions();
            return reply(null, null, null);
        }).given(aiClient).reply(any(), any(), anyBoolean(), any());

        // when
        send("비밀 질문", tripOf(null));

        // then
        assertThat(output).contains("담이 턴 step=PLACES toolCalls=1").doesNotContain("비밀 질문", "안녕하세요!");
    }
}
