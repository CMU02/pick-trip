package travel_agency.pick_trip.domain.dami.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.tuple;
import static org.junit.jupiter.api.Assertions.assertTimeoutPreemptively;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.BDDMockito.given;
import static org.mockito.BDDMockito.willAnswer;
import static org.mockito.BDDMockito.willThrow;
import static org.mockito.Mockito.atLeastOnce;
import static org.mockito.Mockito.clearInvocations;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.HashMap;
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
import travel_agency.pick_trip.domain.content.entity.ContentCategory;
import travel_agency.pick_trip.domain.content.entity.DataStatus;
import travel_agency.pick_trip.domain.content.entity.TravelContent;
import travel_agency.pick_trip.domain.content.repository.ContentDetailRepository;
import travel_agency.pick_trip.domain.content.repository.TravelContentRepository;
import travel_agency.pick_trip.domain.content.service.ContentTraitService;
import travel_agency.pick_trip.domain.dami.closed.DamiClosedDays;
import travel_agency.pick_trip.domain.dami.closed.DamiClosedDays.PlaceDays;
import travel_agency.pick_trip.domain.dami.closed.DamiClosedDays.Status;
import travel_agency.pick_trip.domain.dami.closed.DamiClosedNotice;
import travel_agency.pick_trip.domain.dami.closed.TripPeriod;
import travel_agency.pick_trip.domain.dami.dto.request.DamiBasketItem;
import travel_agency.pick_trip.domain.dami.dto.request.DamiHistoryTurn;
import travel_agency.pick_trip.domain.dami.dto.request.DamiMessageRequest;
import travel_agency.pick_trip.domain.dami.dto.request.DamiTrip;
import travel_agency.pick_trip.domain.dami.dto.request.DamiTripDate;
import travel_agency.pick_trip.domain.dami.dto.response.DamiAction;
import travel_agency.pick_trip.domain.dami.dto.response.DamiActionType;
import travel_agency.pick_trip.domain.dami.dto.response.DamiCondition;
import travel_agency.pick_trip.domain.dami.dto.response.DamiMessageResponse;
import travel_agency.pick_trip.domain.dami.dto.response.DamiMood;
import travel_agency.pick_trip.domain.dami.dto.response.DamiPlace;
import travel_agency.pick_trip.domain.dami.dto.response.DamiStep;
import travel_agency.pick_trip.domain.dami.ui.DamiUiAssembler;
import travel_agency.pick_trip.domain.recommendation.service.RecommendationCriteria;
import travel_agency.pick_trip.domain.recommendation.service.RecommendationService;
import travel_agency.pick_trip.domain.region.Region;
import travel_agency.pick_trip.infra.ai.dami.DamiAiClient;
import travel_agency.pick_trip.infra.ai.dami.DamiAiClient.ClosedInfo;
import travel_agency.pick_trip.infra.ai.dami.DamiModelReply;
import travel_agency.pick_trip.infra.ai.dami.DamiModelReply.ModelAction;
import travel_agency.pick_trip.infra.ai.dami.DamiModelReply.ModelPlace;
import travel_agency.pick_trip.infra.ai.dami.DamiModelReply.ModelUiBlock;

/** 단계 결정과 휴무 안내, 단계마다 달라지는 장소·부품·칩. */
class DamiServiceStepTest {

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
                mock(ContentDetailRepository.class), mock(ContentTraitService.class), uiAssembler, closedDays, DamiPlaceIntros.fromLines(List.of()), true,
                Duration.ofSeconds(45), CLOCK);
        given(validator.validate(any(), any(), any())).willReturn(List.of());
    }

    private static DamiModelReply reply(List<ModelPlace> places, List<ModelAction> actions, List<String> suggestions) {
        return new DamiModelReply("안녕하세요!", DamiMood.happy, places, actions, suggestions);
    }

    private static TravelContent content(String id, DataStatus status) {
        return TravelContent.builder().sourceContentId(id).title("장소" + id).region(Region.HADONG)
                .category(ContentCategory.NATURE).contentTypeId("12").latitude(35.0).longitude(127.0)
                .dataStatus(status).build();
    }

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

    /** 검증 결과가 다음 단계에 이어지는지 볼 때 쓴다. */
    private void useRealValidator() {
        DamiActionValidator real = new DamiActionValidator(contents);
        given(validator.validate(any(), any(), any())).willAnswer(inv ->
                real.validate(inv.getArgument(0), inv.getArgument(1), inv.getArgument(2)));
    }

    /** 모델이 이렇게 답한다. 장소와 부품은 이름만 적는다. */
    private void modelSays(String text, List<String> placeIds, List<ModelAction> actions, List<String> suggestions,
                           String... parts) {
        given(aiClient.reply(any(), any(), anyBoolean(), any())).willReturn(new DamiModelReply(text, DamiMood.happy,
                placeIds.stream().map(id -> new ModelPlace(id)).toList(), actions, suggestions,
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
                        ? Status.ALL_CLOSED : Status.OPEN, List.of())).toList());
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
    @DisplayName("안내를 덧붙일 때는 모델 말의 질문을 빼 질문이 하나만 남고, 물음에 한 대답은 남는다.")
    void reply_appendedNotice_dropsModelQuestions() {
        // given
        closedDuring(PERIOD, "1");
        String notice = DamiClosedNotice.text(List.of("장소1"), PERIOD);
        Map<String, String> expected = new HashMap<>(Map.of(
                "1월 11일 출발, 1박 2일로 바꿔 두었어요. 이대로 일정을 만들까요?", "1월 11일 출발, 1박 2일로 바꿔 두었어요.\n" + notice,
                "주차는 3대까지 돼요.", "주차는 3대까지 돼요.\n" + notice,
                "주차는 3대까지(무료). 이대로 일정을 만들까요?", "주차는 3대까지(무료).\n" + notice,
                "입장료는 1.5천 원이에요\n이대로 만들까요?\n편하게 말해 주세요.", "입장료는 1.5천 원이에요\n편하게 말해 주세요.\n" + notice,
                "더 볼까요? 이대로 일정을 만들까요?", notice,
                "**주차는 돼요.** **이대로 만들까요?** 😊", "**주차는 돼요.**\n" + notice,
                "1. 주차는 돼요.\n2. 이대로 만들까요?!", "1. 주차는 돼요.\n" + notice,
                "1. 2. 이대로 만들까요?😊", notice,
                "주차는 돼요. (이대로 만들까요?)", "주차는 돼요.\n" + notice));
        expected.put("전화번호예요.\n054-639-7691\n이대로 만들까요?", "전화번호예요.\n054-639-7691\n" + notice);
        expected.put("1. 주차를 볼까요?\n2. 이대로 만들까요?", notice);
        expected.put("**1.** 주차를 볼까요?\n- 2. 이대로 만들까요?", notice);

        expected.forEach((modelText, text) -> {
            modelSays(modelText);

            // when
            DamiMessageResponse res = send("주차 돼?", tripOf(START, "1", "2"));

            // then
            assertThat(res.text()).isEqualTo(text);
            assertThat(res.mood()).isEqualTo(text.equals(notice) ? DamiMood.sad : DamiMood.happy);
        });
    }

    @Test
    @DisplayName("모델 말이 아주 길어도 스택이 넘치거나 오래 걸리지 않고 안내를 덧붙인다.")
    void reply_appendedNotice_veryLongText() {
        // given
        closedDuring(PERIOD, "1");
        String notice = DamiClosedNotice.text(List.of("장소1"), PERIOD);

        for (String part : List.of("1. ", "- 1. ", "주차 돼요. ", "만들까요? ", "가", "?", ".", "*", "\n", " ")) {
            modelSays("네. " + part.repeat(50_000) + "끝");

            // when
            DamiMessageResponse res = assertTimeoutPreemptively(Duration.ofSeconds(5),
                    () -> send("주차 돼?", tripOf(START, "1", "2")));

            // then
            assertThat(res.text()).as(part).startsWith("네.").endsWith("끝\n" + notice);
        }
    }

    @Test
    @DisplayName("모델이 질문 문장 안에서 알린 휴무는 질문을 뺄 때 함께 사라지므로 안내에 다시 넣는다.")
    void reply_appendedNotice_restoresClosedToldInQuestion() {
        // given
        closedDuring(PERIOD, "1", "2");
        DamiTrip trip = tripOf(START, "1", "2");

        // when
        modelSays("주차 돼요. 장소1은 1월 11일과 12일 모두 쉬는데 비슷한 곳으로 바꿀까요?");
        DamiMessageResponse inQuestion = send("주차 돼?", trip);
        modelSays("장소1은 1월 11일과 12일 모두 쉬어요. 비슷한 곳으로 바꿀까요?");
        DamiMessageResponse inAnswer = send("주차 돼?", trip);

        // 가운데 질문이 빠지며 앞뒤가 붙으면 알린 것처럼 읽힌다.
        modelSays("장소1도 좋죠! 주차가 궁금하셨어요? 1월 11일과 12일 모두 쉬어요.");
        DamiMessageResponse joined = send("주차 돼?", tripOf(START, "1", "3"));

        // then
        assertThat(joined.text()).endsWith("\n" + DamiClosedNotice.text(List.of("장소1"), PERIOD));
        assertThat(inQuestion.text()).isEqualTo("주차 돼요.\n" + DamiClosedNotice.text(List.of("장소1", "장소2"), PERIOD));
        assertThat(inAnswer.text()).isEqualTo("장소1은 1월 11일과 12일 모두 쉬어요.\n"
                + DamiClosedNotice.text(List.of("장소2"), PERIOD));
    }

    @Test
    @DisplayName("장소 이름에 문장 부호가 있어도 그 자리에서 대답을 자르지 않는다.")
    void reply_appendedNotice_keepsNamesWithPunctuation() {
        // given
        closedDuring(PERIOD, "1");
        String notice = DamiClosedNotice.text(List.of("장소1"), PERIOD);
        // 담은 곳("장소 뭐할까? 카페")과 이번에 추천한 곳("장소St. 하동")의 이름이다.
        modelSays("장소 뭐할까? 카페는 3대까지 돼요. 장소St. 하동으로 바꿀까요?", List.of("St. 하동"), List.of(), List.of());

        // when
        DamiMessageResponse res = send("주차 돼?", tripOf(START, "1", " 뭐할까? 카페"));

        // then
        assertThat(res.text()).isEqualTo("장소 뭐할까? 카페는 3대까지 돼요.\n" + notice);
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
    @DisplayName("날짜를 옮겼다가 쉬는 날짜로 되돌아오면 예전에 알렸거나 그대로 두기로 했어도 다시 알리고 묻는다.")
    void reply_returnedToClosedDate_tellsAndAsksAgain() {
        // given
        closedDuring(PERIOD, "1");
        LocalDate moved = START.plusDays(7);
        String notice = DamiClosedNotice.text(List.of("장소1"), PERIOD);
        String keep = DamiClosedNotice.KEEP_TEXT + " 이대로 일정을 만들까요?";

        for (List<DamiHistoryTurn> before : List.of(List.of(said(TOLD)), List.of(said(TOLD), said(keep)))) {
            List<DamiHistoryTurn> history = new ArrayList<>(before);
            history.add(said("1월 18일로 옮겼어요."));

            // when: 말로 되돌린 턴
            modelSays("되돌렸어요. 이대로 일정을 만들까요?", List.of(), List.of(modelDate("2027-01-11", "1")), List.of(),
                    "PlanPreview");
            given(validator.validate(any(), any(), any())).willReturn(List.of(date(START, 1)));
            DamiMessageResponse returned = send("다시 11일로 할래", tripOf(moved, "1", "2"),
                    history.toArray(DamiHistoryTurn[]::new));

            // then
            assertThat(returned.text()).isEqualTo(notice);
            assertThat(returned.step()).isEqualTo(DamiStep.CLOSED);

            // when: 아직 정하지 않은 다음 턴, 그대로 두기로 한 턴, 그 뒤의 턴
            given(validator.validate(any(), any(), any())).willReturn(List.of());
            history.add(said(returned.text()));
            modelSays("주차할 수 있어요.");
            DamiMessageResponse undecided = send("주차 돼?", tripOf(START, "1", "2"),
                    history.toArray(DamiHistoryTurn[]::new));
            modelSays("이대로 일정을 만들까요?");
            DamiMessageResponse kept = send("그대로 둘래", tripOf(START, "1", "2"),
                    history.toArray(DamiHistoryTurn[]::new));
            history.add(said(kept.text()));
            modelSays("주차할 수 있어요.");
            DamiMessageResponse after = send("주차 돼?", tripOf(START, "1", "2"),
                    history.toArray(DamiHistoryTurn[]::new));

            // then
            assertThat(undecided.text()).isEqualTo("주차할 수 있어요.");
            assertThat(undecided.step()).isEqualTo(DamiStep.CLOSED);
            assertThat(kept.text()).isEqualTo(keep);
            assertThat(kept.step()).isEqualTo(DamiStep.PLAN);
            assertThat(after.text()).isEqualTo("주차할 수 있어요.");
            assertThat(after.step()).isEqualTo(DamiStep.PLAN);
        }
    }

    @Test
    @DisplayName("그대로 두기로 했던 곳을 뺐다가 다시 담으면 그곳만 다시 알린다.")
    void reply_closedPlaceAddedBack_tellsAgain() {
        // given
        closedDuring(PERIOD, "1", "2");
        modelSays("담았어요!", List.of(), List.of(modelAction(DamiActionType.ADD_PLACES, "1")), List.of());
        given(validator.validate(any(), any(), any())).willReturn(List.of(places(DamiActionType.ADD_PLACES, "1")));

        // when
        DamiMessageResponse res = send("장소1 다시 담아 줘", tripOf(START, "2", "3"),
                said(DamiClosedNotice.text(List.of("장소1", "장소2"), PERIOD)), said(DamiClosedNotice.KEEP_TEXT));

        // then
        assertThat(res.text()).isEqualTo(DamiClosedNotice.text(List.of("장소1"), PERIOD));
        assertThat(res.step()).isEqualTo(DamiStep.CLOSED);
    }

    @Test
    @DisplayName("날짜를 정하면서 바꾸기에 실패하면 그 말만 하고, 쉬는 곳은 다음 턴에 알린다.")
    void reply_dateSetWithFailedSwap_tellsClosedNextTurn() {
        // given
        useRealValidator();
        closedDuring(PERIOD, "1");
        // 바구니와 지역이 다른 곳은 검증에서 버려진다.
        modelSays("1월 11일로 정하고 바꿨어요!", List.of(), List.of(modelDate("2027-01-11", "1"),
                modelAction(DamiActionType.REMOVE_PLACE, "1"), modelAction(DamiActionType.ADD_PLACES, "Y9")),
                List.of(), "PlanPreview");

        // when
        DamiMessageResponse failed = send("1월 11일 1박, 장소Y9로 바꿔 줘", tripOf(null, "1", "2"));
        modelSays("이대로 일정을 만들까요?", "PlanPreview");
        DamiMessageResponse next = send("응", tripOf(START, "1", "2"), said(failed.text()));

        // then
        assertThat(failed.actions()).extracting(DamiAction::type).containsExactly(DamiActionType.SET_TRIP_DATE);
        assertThat(failed.text()).isEqualTo(SWAP_FAILED);
        assertThat(failed.step()).isEqualTo(DamiStep.CLOSED);
        assertThat(next.text()).isEqualTo(DamiClosedNotice.text(List.of("장소1"), PERIOD));
        assertThat(next.step()).isEqualTo(DamiStep.CLOSED);
    }

    /** 모델이 이 action 들을 냈을 때의 답. 추천과 조건은 같게 둔다. */
    private DamiMessageResponse sendWith(List<ModelAction> actions, String text, List<String> placeIds, String message,
                                         DamiTrip trip, DamiHistoryTurn... history) {
        modelSays("");
        given(aiClient.reply(any(), any(), anyBoolean(), any())).willReturn(new DamiModelReply(text, DamiMood.happy,
                placeIds.stream().map(id -> new ModelPlace(id)).toList(), actions, List.of(),
                List.of(new ModelUiBlock("PlaceCard", null, null, null, null)), null,
                List.of(DamiModelReply.ModelCondition.TRIP_DATE)));
        return send(message, trip, history);
    }

    private static ModelAction modelRegion(String region) {
        return new ModelAction(DamiActionType.SET_REGION, region, null, null, null, null, null, null, null, null, null);
    }

    @Test
    @DisplayName("모델이 날짜와 지역을 틀리게 내면 말한 값으로 고치고, 답은 바르게 낸 경우와 같다.")
    void reply_invalidRegionAndDate_sameAsValid() {
        // given
        useRealValidator();
        DamiTrip empty = new DamiTrip(null, null, null, null, null, null, List.of());
        String message = "1월 11일에 영주 1박 2일";
        String text = "1월 11일 출발 1박 2일로 정했어요. 여기는 어때요?";
        List<String> places = List.of("Y1", "Y2");
        DamiMessageResponse expected = sendWith(List.of(modelRegion("YEONGJU"), modelDate("2027-01-11", "1")), text,
                places, message, empty);

        for (ModelAction date : List.of(modelDate(null, "1"), modelDate("2026-01-11", "1"), modelDate("2026-01-11", null),
                modelDate("2027-01-11", null), modelDate("1월 11일", "1박"))) {
            for (String region : Arrays.asList("YEONGJU", "영주", "영주시", null)) {
                // when
                DamiMessageResponse res = sendWith(List.of(modelRegion(region), date), text, places, message, empty);

                // then
                assertThat(res).as("region=%s date=%s", region, date).isEqualTo(expected);
            }
        }
        assertThat(expected.step()).isEqualTo(DamiStep.PLACES);
        assertThat(expected.actions()).extracting(DamiAction::type)
                .containsExactly(DamiActionType.SET_REGION, DamiActionType.SET_TRIP_DATE);
        assertThat(expected.conditions()).containsExactlyInAnyOrder(DamiCondition.REGION, DamiCondition.TRIP_DATE);
    }

    @Test
    @DisplayName("날짜를 물은 뒤 날짜만 답했는데 모델이 지난해로 내면, 앞서 말한 박 수로 날짜를 정하고 쉬는 곳을 알린다.")
    void reply_dateOnlyWithPastYear_filledFromHistory() {
        // given
        useRealValidator();
        closedDuring(PERIOD, "Y1");
        DamiTrip trip = new DamiTrip("YEONGJU", null, null, null, null, null,
                List.of(new DamiBasketItem("Y1", null, null, null), new DamiBasketItem("Y2", null, null, null)));
        DamiHistoryTurn asked = new DamiHistoryTurn("영주 1박 2일, 부모님과 함께 가요", "언제 출발하세요?", List.of());
        String text = "1월 11일 출발 1박 2일로 정했어요. 이대로 일정을 만들까요?";

        // when & then
        for (ModelAction date : List.of(modelDate("2026-01-11", "1"), modelDate("2026-01-11", null), modelDate(null, null))) {
            DamiMessageResponse res = sendWith(List.of(date), text, List.of(), "1월 11일", trip, asked);
            assertThat(res.actions()).extracting(DamiAction::startDate, DamiAction::nights).containsExactly(tuple(START, 1));
            assertThat(res.text()).isEqualTo(DamiClosedNotice.text(List.of("장소Y1"), PERIOD));
            assertThat(res.step()).isEqualTo(DamiStep.CLOSED);
        }
    }

    @Test
    @DisplayName("당일치기 날짜를 지난해로 내도 바로잡아 그날 쉬는 곳을 알린다.")
    void reply_dayTripWithPastYear_tellsClosed() {
        // given
        useRealValidator();
        TripPeriod dayTrip = new TripPeriod(LocalDate.of(2027, 1, 4), 0);
        closedDuring(dayTrip, "1");

        // when
        DamiMessageResponse res = sendWith(List.of(modelDate("2026-01-04", "0")), "1월 4일 당일치기로 정했어요.",
                List.of(), "1월 4일에 당일치기로 갈게", tripOf(null, "1", "2"));

        // then
        assertThat(res.actions()).extracting(DamiAction::startDate, DamiAction::nights)
                .containsExactly(tuple(dayTrip.startDate(), 0));
        assertThat(res.text()).isEqualTo(DamiClosedNotice.text(List.of("장소1"), dayTrip));
        assertThat(res.step()).isEqualTo(DamiStep.CLOSED);
    }

    @Test
    @DisplayName("지역을 고른 답에서 모델이 지역 이름이나 모르는 값을 내도 지역이 정해진다.")
    void reply_unknownRegionValue_movesPastRegion() {
        // given
        useRealValidator();

        for (String region : Arrays.asList("영주", " 영주 ", "yeongju", "경북 영주", null)) {
            // when
            DamiMessageResponse res = sendWith(List.of(modelRegion(region)), "영주로 여행지를 정했어요.", List.of(),
                    "영주로 볼래", new DamiTrip(null, null, null, null, null, null, List.of()));

            // then
            assertThat(res.actions()).extracting(DamiAction::region).containsExactly("YEONGJU");
            assertThat(res.step()).isEqualTo(DamiStep.PLACES);
        }
    }

    @Test
    @DisplayName("말한 지역의 장소를 추천하면서 지역 action을 빠뜨리면 서버가 지역을 정해 장소 단계로 간다.")
    void reply_missedRegion_added() {
        // given
        useRealValidator();
        modelSays("영주에서 부모님과 가기 좋은 곳이에요.", List.of("Y1", "Y2"), List.of(), List.of(), "PlaceCard");

        // when
        DamiMessageResponse res = send("영주 1박 2일, 부모님과 함께 가요",
                new DamiTrip(null, null, null, null, null, null, List.of()));

        // then
        assertThat(res.actions()).extracting(DamiAction::type, DamiAction::region)
                .containsExactly(tuple(DamiActionType.SET_REGION, "YEONGJU"));
        assertThat(res.step()).isEqualTo(DamiStep.PLACES);
        assertThat(res.suggestions()).containsExactly("이걸로 정할게", "다른 곳도 볼래");
    }

    @Test
    @DisplayName("지역이 없어도 담은 곳의 지역으로 검증기가 지역을 정해 주면 날짜 단계로 간다.")
    void reply_noRegionButPlacesAdded_goesToDate() {
        // given
        useRealValidator();
        modelSays("담았어요. 언제 출발하세요?", List.of(), List.of(modelAction(DamiActionType.ADD_PLACES, "1", "2")),
                List.of(), "DatePicker");

        // when
        DamiMessageResponse res = send("이걸로 정할게", new DamiTrip(null, null, null, null, null, null, List.of()));

        // then
        assertThat(res.actions()).extracting(DamiAction::type)
                .containsExactlyInAnyOrder(DamiActionType.SET_REGION, DamiActionType.ADD_PLACES);
        assertThat(res.step()).isEqualTo(DamiStep.DATE);
        assertThat(assembled().parts()).containsExactly("DatePicker");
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
    @DisplayName("바꾸기에 실패한 답은 다른 곳을 찾을지 묻는 말이라 날짜나 일정 단계로 가지 않는다.")
    void reply_failedSwap_staysOnPlaces() {
        // given
        closedDuring(PERIOD);
        for (LocalDate startDate : Arrays.asList(START, null)) {
            modelSays("바꿨어요!", List.of("9"), List.of(modelAction(DamiActionType.REMOVE_PLACE, "1"),
                    modelAction(DamiActionType.ADD_PLACES, "9")), List.of("고마워, 일정 만들어 줘"), "PlanPreview", "PrimaryButton",
                    "DatePicker");

            // when
            DamiMessageResponse res = send("담은 곳으로 정할게", tripOf(startDate, "1", "2"));

            // then
            assertThat(res.text()).isEqualTo(SWAP_FAILED);
            assertThat(res.step()).isEqualTo(DamiStep.PLACES);
            assertThat(res.places()).isEmpty();
            assertThat(res.suggestions()).containsExactly("이걸로 정할게", "다른 곳도 볼래");
            assertThat(assembled().stepUi().step()).isEqualTo(DamiStep.PLACES);
        }
    }

    @Test
    @DisplayName("바꾸기에 실패했는데 칩이 하나도 없으면 다른 곳을 볼 칩을 두고, 버린 말에 딸린 묻기 부품도 쓰지 않는다.")
    void reply_failedSwapWithoutChips_offersMorePlaces() {
        // given
        closedDuring(PERIOD);
        modelSays("바꿨어요!", List.of("9"), List.of(modelAction(DamiActionType.REMOVE_PLACE, "1"),
                modelAction(DamiActionType.ADD_PLACES, "9")), List.of(), "AskDami");

        // when
        DamiMessageResponse res = send("장소9로 바꿔 줘", tripOf(START, "1"));

        // then
        assertThat(res.step()).isEqualTo(DamiStep.PLACES);
        assertThat(res.suggestions()).containsExactly("다른 곳도 볼래");
        assertThat(assembled().stepUi().allowAsk()).isFalse();
    }

    @Test
    @DisplayName("쉬는 곳이 남은 채 바꾸기에 실패하면 날짜를 바꾸려던 답이라도 휴무 단계에 머문다.")
    void reply_failedSwapWithClosedLeft_staysOnClosed() {
        // given
        closedDuring(PERIOD, "1");
        modelSays("바꿨어요!", List.of(), List.of(modelAction(DamiActionType.REMOVE_PLACE, "1"),
                modelAction(DamiActionType.ADD_PLACES, "9")), List.of(), "DatePicker");

        // when
        DamiMessageResponse res = send("날짜를 바꿀래", tripOf(START, "1", "2"), said(TOLD));

        // then
        assertThat(res.text()).isEqualTo(SWAP_FAILED);
        assertThat(res.step()).isEqualTo(DamiStep.CLOSED);
        assertThat(res.suggestions()).containsExactly("비슷한 곳으로 바꿔 줘", "날짜를 바꿀래", "그대로 둘래");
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
    @DisplayName("정해진 칩과 뜻이 겹치는 모델 제안은 거르고, 장소 이름이나 다른 조건이 든 말은 남긴다.")
    void reply_placesStep_dropsSuggestionsSameAsFixed() {
        // given
        DamiTrip trip = tripOf(null, "1", "2");
        List<String> same = List.of("이대로 정할게요", "이걸로 할게요!", "이 중에서 두 곳만 담을게요", "이대로 모두 담을게",
                "담은 곳으로 정할게", "더 보여 줘", "다른 곳 더 보여 주세요.", "다른 곳도 볼래요", "더 알아볼래요",
                "더 보여줘", "다른 곳 추천해줘", "더 찾아볼래요", "응, 더 보여 줘", "네, 이대로 정할게요", "이 두 곳으로 정할게", "이 두 곳으로 정할게요.");
        List<String> different = List.of("죽계구곡이랑 희방폭포 담아 줘", "이 중에서 죽계구곡으로 정할게", "죽계구곡 담을게요",
                "맛집 더 보여 줘", "실내로 더 찾아 줘", "주차 돼?",
                "응, 죽계구곡 담아줘", "죽계구곡 근처 더 추천해 줘");

        // when & then
        for (String suggestion : same) {
            modelSays("이대로 정할까요?", List.of(), List.of(), List.of(suggestion, "맛집은?"));
            assertThat(send("추천해 줘", trip).suggestions()).as(suggestion)
                    .containsExactly("이걸로 정할게", "다른 곳도 볼래", "맛집은?");
        }
        for (String suggestion : different) {
            modelSays("이대로 정할까요?", List.of(), List.of(), List.of(suggestion, "맛집은?"));
            assertThat(send("추천해 줘", trip).suggestions())
                    .containsExactly("이걸로 정할게", "다른 곳도 볼래", suggestion);
        }
    }

    @Test
    @DisplayName("함께 담을 수 있는 곳이 두 곳이 안 되면 정하는 칩 없이, 추천한 곳이 있을 때만 더 보기 칩을 앞에 둔다.")
    void reply_placesStep_morePlacesWhenTooFew() {
        // given
        List<String> suggestions = List.of("주차 돼?", "더 보여 줘", "이대로 정할게요", "맛집은?", "카페는?");
        List<String> expected = List.of("다른 곳도 볼래", "주차 돼?", "맛집은?");

        // when & then
        modelSays("한 곳 찾았어요.", List.of("1"), List.of(), suggestions);
        assertThat(send("추천해 줘", tripOf(null)).suggestions()).isEqualTo(expected);
        assertThat(assembled().stepUi().allowAsk()).isTrue();
        // 이미 담은 곳을 다시 보여 주면 한 곳이다.
        assertThat(send("추천해 줘", tripOf(null, "1")).suggestions()).isEqualTo(expected);
        // 두 지역을 섞어 추천했거나 바구니와 지역이 다르면 함께 담을 수 없다.
        modelSays("두 지역을 찾았어요.", List.of("1", "Y1"), List.of(), suggestions);
        assertThat(send("추천해 줘", tripOf(null)).suggestions()).isEqualTo(expected);
        modelSays("영주도 있어요.", List.of("Y1", "Y2"), List.of(), suggestions);
        assertThat(send("추천해 줘", tripOf(null, "1")).suggestions()).isEqualTo(expected);
        // 추천한 곳이 없으면 더 볼 "다른 곳"도 없어 모델의 제안을 그대로 쓴다.
        modelSays("어떤 곳이 좋으세요?", List.of(), List.of(), List.of("자연이 좋아", "맛집은?"));
        assertThat(send("추천해 줘", tripOf(null)).suggestions()).containsExactly("자연이 좋아", "맛집은?");
    }

    @Test
    @DisplayName("날짜를 정하지 못했으면 말한 박 수를 조립에 넘기고, 범위를 넘으면 넘기지 않는다.")
    void reply_nightsOnly_passedToAssembler() {
        // given
        DamiTrip trip = tripOf(null, "1", "2");
        Map<ModelAction, Integer> expected = new HashMap<>();
        expected.put(modelDate(null, "1"), 1);
        expected.put(modelDate(null, "0"), 0);
        expected.put(modelDate(null, "45"), null);
        expected.put(modelDate(null, "-1"), null);
        // 지난 날짜는 버려져도 말한 박 수는 달력에 남긴다.
        expected.put(modelDate("2020-01-01", "1"), 1);

        expected.forEach((action, nights) -> {
            modelSays("언제 출발하세요?", List.of(), List.of(action), List.of(), "DatePicker");

            // when
            DamiMessageResponse res = send("담은 곳으로 정할게", trip);

            // then
            assertThat(res.step()).isEqualTo(DamiStep.DATE);
            assertThat(assembled().stepUi().askedNights()).as("action=%s", action).isEqualTo(nights);
        });
    }

    /** 이번 턴에 정한 기간에 소수서원은 하루 쉬고 무섬마을은 모른다. */
    private void partlyClosed() {
        given(closedDays.check(any(), any())).willReturn(List.of(
                new PlaceDays("1", "소수서원", Status.SOME_CLOSED, List.of(START.plusDays(1))),
                new PlaceDays("2", "무섬마을", Status.UNKNOWN, List.of())));
    }

    private static final String PARTLY = "소수서원은 1월 12일(화)에 쉬어요. 무섬마을은 가기 전에 쉬는 날을 확인해 보세요.";

    @Test
    @DisplayName("말로 날짜를 정하거나 바꾼 턴에는 일부만 쉬는 곳과 확인할 곳을 모델의 질문 앞에 알린다.")
    void reply_dateSet_tellsPartlyClosedBeforeQuestion() {
        // given
        useRealValidator();
        partlyClosed();
        Map<String, String> expected = Map.of(
                "1월 11일로 정했어요. 이대로 일정을 만들까요?", "1월 11일로 정했어요.\n" + PARTLY + "\n이대로 일정을 만들까요?",
                // 질문은 답의 끝에 하나만 남긴다.
                "괜찮으세요? 이대로 만들까요? 편하게 말해 주세요.", "편하게 말해 주세요.\n" + PARTLY + "\n이대로 만들까요?",
                "이대로 일정을 만들까요?", PARTLY + "\n이대로 일정을 만들까요?",
                "1월 11일로 정했어요.", "1월 11일로 정했어요.\n" + PARTLY,
                // 모델이 이미 같은 말을 했으면 되풀이하지 않는다.
                "소수서원은 1월 12일(화)에 쉬어요. 만들까요?",
                "소수서원은 1월 12일(화)에 쉬어요.\n무섬마을은 가기 전에 쉬는 날을 확인해 보세요.\n만들까요?");

        for (LocalDate before : Arrays.asList(null, START.plusDays(7))) {
            expected.forEach((modelText, text) -> {
                modelSays(modelText, List.of(), List.of(modelDate("2027-01-11", "1")), List.of(), "PlanPreview");

                // when
                DamiMessageResponse res = send("1월 11일 1박", tripOf(before, "1", "2"));

                // then
                assertThat(res.text()).isEqualTo(text);
                assertThat(res.step()).isEqualTo(DamiStep.PLAN);
                assertThat(res.mood()).isEqualTo(DamiMood.happy);
            });
        }
    }

    @Test
    @DisplayName("날짜가 있는데 말로 담거나 바꾸면 새로 담긴 곳만 알리고, 이미 있던 곳은 다시 알리지 않는다.")
    void reply_placesAdded_tellsOnlyNewPartlyClosed() {
        // given
        useRealValidator();
        Map<String, PlaceDays> days = Map.of(
                "1", new PlaceDays("1", "소수서원", Status.SOME_CLOSED, List.of(START.plusDays(1))),
                "2", new PlaceDays("2", "무섬마을", Status.UNKNOWN, List.of()),
                "3", new PlaceDays("3", "부석사", Status.SOME_CLOSED, List.of(START)),
                "4", new PlaceDays("4", "선비촌", Status.UNKNOWN, List.of()),
                "5", new PlaceDays("5", "소백산", Status.OPEN, List.of()));
        given(closedDays.check(any(), any())).willAnswer(inv -> inv.<Collection<String>>getArgument(0).stream()
                .map(days::get).toList());
        ModelAction add = modelAction(DamiActionType.ADD_PLACES, "3", "4");
        String question = "이대로 일정을 만들까요?";

        // when
        modelSays("담았어요. " + question, List.of(), List.of(add), List.of(), "PlanPreview");
        DamiMessageResponse added = send("이걸로 정할게", tripOf(START, "1", "2"));
        DamiMessageResponse withoutDate = send("이걸로 정할게", tripOf(null, "1", "2"));
        modelSays("바꿨어요. " + question, List.of(), List.of(modelAction(DamiActionType.REMOVE_PLACE, "1"),
                modelAction(DamiActionType.ADD_PLACES, "3")), List.of(), "PlanPreview");
        DamiMessageResponse swapped = send("부석사로 바꿔 줘", tripOf(START, "1", "2"));
        modelSays("담았어요. " + question, List.of(), List.of(modelAction(DamiActionType.ADD_PLACES, "5")), List.of());
        DamiMessageResponse open = send("소백산 담아 줘", tripOf(START, "1", "2"));

        // then
        assertThat(added.text()).isEqualTo("담았어요.\n부석사는 1월 11일(월)에 쉬어요. 선비촌은 가기 전에 쉬는 날을 확인해 보세요.\n"
                + question);
        assertThat(swapped.text()).isEqualTo("바꿨어요.\n부석사는 1월 11일(월)에 쉬어요.\n" + question);
        assertThat(open.text()).isEqualTo("담았어요. " + question);
        assertThat(List.of(added, swapped, open)).extracting(DamiMessageResponse::step).containsOnly(DamiStep.PLAN);
        assertThat(withoutDate.text()).isEqualTo("담았어요. " + question);
    }

    @Test
    @DisplayName("날짜와 바구니가 그대로인 턴, 여행 내내 쉬는 곳을 알리는 턴, 바꾸지 못한 턴에는 일부만 쉬는 곳을 덧붙이지 않는다.")
    void reply_partlyClosed_notToldOtherwise() {
        // given
        useRealValidator();
        partlyClosed();

        // when
        modelSays("주차할 수 있어요.");
        DamiMessageResponse sameDate = send("주차 돼?", tripOf(START, "1", "2"));
        modelSays("바꿨어요!", List.of(), List.of(modelDate("2027-01-11", "1"),
                modelAction(DamiActionType.REMOVE_PLACE, "1"), modelAction(DamiActionType.ADD_PLACES, "Y9")), List.of());
        DamiMessageResponse swapFailed = send("1월 11일 1박, 장소Y9로 바꿔 줘", tripOf(null, "1", "2"));
        given(closedDays.check(any(), any())).willReturn(List.of(
                new PlaceDays("1", "소수서원", Status.SOME_CLOSED, List.of(START)),
                new PlaceDays("2", "소수박물관", Status.ALL_CLOSED, PERIOD.dates())));
        modelSays("정했어요.", List.of(), List.of(modelDate("2027-01-11", "1")), List.of());
        DamiMessageResponse closed = send("1월 11일 1박", tripOf(null, "1", "2"));

        // then
        assertThat(sameDate.text()).isEqualTo("주차할 수 있어요.");
        assertThat(swapFailed.text()).isEqualTo(SWAP_FAILED);
        assertThat(closed.text()).isEqualTo(DamiClosedNotice.text(List.of("소수박물관"), PERIOD));
        assertThat(closed.step()).isEqualTo(DamiStep.CLOSED);
    }

    @Test
    @DisplayName("그대로 두기로 한 뒤 모델이 그 휴무를 다시 말해도 다시 묻지 않는다.")
    void reply_closedMentionedAfterKeep_staysKept() {
        // given
        TripPeriod dayTrip = new TripPeriod(LocalDate.of(2027, 1, 4), 0);
        closedDuring(dayTrip, "1");
        DamiTrip trip = new DamiTrip("HADONG", new DamiTripDate(dayTrip.startDate(), 0), null, null, null, null,
                List.of(new DamiBasketItem("1", null, null, null), new DamiBasketItem("2", null, null, null)));
        List<DamiHistoryTurn> history = new ArrayList<>();
        history.add(said(DamiClosedNotice.text(List.of("장소1"), dayTrip)));

        // when
        for (Map.Entry<String, String> turn : List.of(Map.entry("그대로 둘래", "이대로 일정을 만들까요?"),
                Map.entry("10시에 출발할래", "10시로 바꿨어요. 장소1은 1월 4일에 쉬니 장소2부터 들러 보세요."),
                Map.entry("장소2 주차 돼?", "주차할 수 있어요."))) {
            modelSays(turn.getValue());
            DamiMessageResponse res = send(turn.getKey(), trip, history.toArray(DamiHistoryTurn[]::new));
            history.add(said(res.text()));

            // then
            assertThat(res.step()).as(turn.getKey()).isEqualTo(DamiStep.PLAN);
            assertThat(res.text()).endsWith(turn.getValue());
        }
    }

    @Test
    @DisplayName("칩과 다른 말로 그대로 두겠다고 해도 모델이 정해진 문장으로 답을 시작하면 그대로 두기로 받는다.")
    void reply_modelStartsWithKeepText_countsAsKeep() {
        // given
        useRealValidator();
        closedDuring(PERIOD, "1");
        DamiTrip trip = tripOf(START, "1", "2");
        String keep = DamiClosedNotice.KEEP_TEXT + " 이대로 일정을 만들까요?";

        // when
        modelSays(keep);
        DamiMessageResponse kept = send("그냥 그대로 가자", trip, said(TOLD));
        DamiMessageResponse untold = send("그냥 그대로 가자", trip);
        modelSays("어느 곳으로 바꿀까요?", "PlanPreview");
        DamiMessageResponse swap = send("비슷한 곳으로 바꿔 줘", trip, said(TOLD));
        modelSays(DamiClosedNotice.KEEP_TEXT + " 다른 곳으로 바꿀까요?");
        DamiMessageResponse asked = send("음", trip, said(TOLD));
        modelSays(keep, List.of(), List.of(modelAction(DamiActionType.ADD_PLACES, "3")), List.of());
        DamiMessageResponse changed = send("장소3도 담아 줘", trip, said(TOLD));

        // then
        assertThat(kept.text()).isEqualTo(keep);
        assertThat(kept.step()).isEqualTo(DamiStep.PLAN);
        assertThat(List.of(untold, swap, asked, changed)).allSatisfy(res -> {
            assertThat(res.text()).doesNotContain(DamiClosedNotice.KEEP_TEXT);
            assertThat(res.step()).isEqualTo(DamiStep.CLOSED);
        });
    }

    @Test
    @DisplayName("기간과 바구니가 그대로면 휴무를 다시 읽지 않고, 바뀌었거나 처음에 못 읽었으면 다시 읽는다.")
    void reply_closedDays_readAgainOnlyWhenNeeded() {
        // given
        useRealValidator();
        closedDuring(PERIOD, "1");
        DamiTrip trip = tripOf(START, "1", "2");

        // when & then
        modelSays("주차할 수 있어요.");
        send("주차 돼?", trip);
        verify(closedDays, times(1)).check(argThat(ids -> !ids.isEmpty()), any());

        clearInvocations(closedDays);
        modelSays("담았어요.", List.of(), List.of(modelAction(DamiActionType.ADD_PLACES, "3")), List.of());
        send("장소3 담아 줘", trip);
        verify(closedDays, times(2)).check(argThat(ids -> !ids.isEmpty()), any());

        clearInvocations(closedDays);
        willThrow(new IllegalStateException("db down"))
                .willReturn(List.of(new PlaceDays("1", "장소1", Status.ALL_CLOSED, PERIOD.dates())))
                .given(closedDays).check(any(), any());
        modelSays("주차할 수 있어요.");
        assertThat(send("주차 돼?", trip).step()).isEqualTo(DamiStep.CLOSED);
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
            inv.<DamiTools>getArgument(1).getPlaceDetail(null);
            return reply(null, null, null);
        }).given(aiClient).reply(any(), any(), anyBoolean(), any());

        // when
        send("비밀 질문", tripOf(null));

        // then
        assertThat(output).contains("담이 턴 step=PLACES toolCalls=1").doesNotContain("비밀 질문", "안녕하세요!");
    }
}
