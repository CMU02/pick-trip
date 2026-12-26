package travel_agency.pick_trip.domain.dami.ui;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyIterable;
import static org.mockito.BDDMockito.given;
import static org.mockito.Mockito.mock;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.StreamSupport;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;
import travel_agency.pick_trip.domain.basket.entity.TravelCondition;
import travel_agency.pick_trip.domain.content.entity.ContentCategory;
import travel_agency.pick_trip.domain.content.entity.ContentDetail;
import travel_agency.pick_trip.domain.content.entity.DataStatus;
import travel_agency.pick_trip.domain.content.entity.FamilyTag;
import travel_agency.pick_trip.domain.content.entity.TravelContent;
import travel_agency.pick_trip.domain.content.repository.ContentDetailRepository;
import travel_agency.pick_trip.domain.content.repository.TravelContentRepository;
import travel_agency.pick_trip.domain.content.service.ContentSummaries;
import travel_agency.pick_trip.domain.content.service.ContentTraitService;
import travel_agency.pick_trip.domain.content.service.ContentTraits;
import travel_agency.pick_trip.domain.dami.dto.request.DamiTrip;
import travel_agency.pick_trip.domain.dami.dto.request.DamiTripDate;
import travel_agency.pick_trip.domain.dami.dto.response.DamiAction;
import travel_agency.pick_trip.domain.dami.dto.response.DamiActionType;
import travel_agency.pick_trip.domain.dami.dto.response.DamiMissing;
import travel_agency.pick_trip.domain.dami.dto.response.DamiPlace;
import travel_agency.pick_trip.domain.dami.dto.response.DamiStep;
import travel_agency.pick_trip.domain.dami.service.DamiReadiness;
import travel_agency.pick_trip.domain.dami.service.DamiTripState;
import travel_agency.pick_trip.domain.itinerary.scheduling.TravelMode;
import travel_agency.pick_trip.domain.region.Region;
import travel_agency.pick_trip.infra.ai.dami.DamiModelReply.ModelUiBlock;

class DamiUiAssemblerTest {

    private static final DamiReadiness.Result READY = new DamiReadiness.Result(List.of(), true);
    private static final DamiReadiness.Result NOT_READY =
            new DamiReadiness.Result(List.of(DamiMissing.TRIP_DATE), false);
    private static final DamiTrip EMPTY_TRIP =
            new DamiTrip("HADONG", null, null, null, List.of(TravelMode.CAR), null, null);

    private final TravelContentRepository contentRepository = mock(TravelContentRepository.class);
    private final ContentDetailRepository detailRepository = mock(ContentDetailRepository.class);
    private final ContentTraitService traitService = mock(ContentTraitService.class);
    private final Map<String, TravelContent> contents = new HashMap<>();
    private final Map<String, ContentDetail> details = new HashMap<>();

    private DamiUiAssembler assembler;

    @BeforeEach
    void setUp() {
        assembler = new DamiUiAssembler(contentRepository, detailRepository, traitService, () -> "dami-test");
        putContent("A", Region.HADONG, DataStatus.ACTIVE);
        putContent("B", Region.HADONG, DataStatus.ACTIVE);
        putContent("C", Region.HADONG, DataStatus.ACTIVE);
        putContent("D", Region.YEONGJU, DataStatus.ACTIVE);
        putContent("X", Region.HADONG, DataStatus.INACTIVE);
        // ACTIVE지만 좌표가 없어 카드 응답으로 바꿀 수 없는 콘텐츠
        contents.put("N", TravelContent.builder().sourceContentId("N").contentTypeId("12").title("N 장소")
                .region(Region.HADONG).category(ContentCategory.ATTRACTION).latitude(null).longitude(127.7)
                .dataStatus(DataStatus.ACTIVE).build());
        putDetail("A", "월요일");
        putDetail("B", null);
        given(contentRepository.findAllById(anyIterable())).willAnswer(inv -> found(inv.getArgument(0), contents));
        given(detailRepository.findAllById(anyIterable())).willAnswer(inv -> found(inv.getArgument(0), details));
        given(traitService.findTraits(any())).willReturn(Map.of(
                "A", new ContentTraits(null, null, Set.of(FamilyTag.PARKING)),
                "B", new ContentTraits(null, null, Set.of(FamilyTag.STROLLER_OK))));
    }

    @Test
    @DisplayName("고른 부품은 Stack root 아래에 담은 createSurface 메시지 하나가 된다.")
    void assemble_buildsSingleCreateSurface() {
        // given
        List<ModelUiBlock> blocks = List.of(block("PlanPreview"), block("PrimaryButton"));

        // when
        List<Map<String, Object>> messages = assemble(DamiStep.PLAN, blocks, List.of(), EMPTY_TRIP, List.of(), READY);

        // then
        assertThat(messages).hasSize(1);
        Map<String, Object> message = messages.get(0);
        assertThat(message.get("version")).isEqualTo("1.0");
        Map<String, Object> surface = map(message.get("createSurface"));
        assertThat(surface.get("surfaceId")).isEqualTo("dami-test");
        assertThat(surface.get("catalogId")).isEqualTo(DamiUiAssembler.CATALOG_ID).isEqualTo("pick-trip:dami-travel/1");
        List<Map<String, Object>> components = components(messages);
        assertThat(components.get(0)).isEqualTo(Map.of("id", "root", "component", "Stack",
                "children", List.of("c1", "c2")));
        assertThat(components.get(1).get("id")).isEqualTo("c1");
        assertThat(components.get(2).get("id")).isEqualTo("c2");
    }

    @Test
    @DisplayName("날짜선택과 담이에게묻기는 데이터 경로와 이벤트를 채운다.")
    void assemble_dateAndAsk_fillsPathsAndEvents() {
        // when
        List<Map<String, Object>> date = assemble(DamiStep.DATE, List.of(block("DatePicker")), List.of(), EMPTY_TRIP,
                List.of(), NOT_READY);
        List<Map<String, Object>> asked = assemble(DamiStep.PLACES, List.of(ask("1박이면 충분해?")), List.of(),
                EMPTY_TRIP, List.of(), NOT_READY);

        // then
        Map<String, Object> picker = components(date).get(1);
        assertThat(picker.get("component")).isEqualTo("DatePicker");
        assertThat(picker.get("startDate")).isEqualTo(Map.of("@path", "/trip/startDate"));
        assertThat(picker.get("nights")).isEqualTo(Map.of("@path", "/trip/nights"));
        assertThat(eventName(picker, "action")).isEqualTo("set_trip_date");
        Map<String, Object> askDami = components(asked).get(1);
        assertThat(askDami.get("question")).isEqualTo("1박이면 충분해?");
        assertThat(eventName(askDami, "action")).isEqualTo("ask_dami");
        assertThat(map(map(askDami.get("action")).get("event")).get("userMessage")).isEqualTo("1박이면 충분해?");
    }

    @Test
    @DisplayName("부품 목록이 없거나 형식이 어긋난 부품뿐이면 빈 목록을 돌려준다.")
    void assemble_malformedBlocks_ignored() {
        // given
        List<ModelUiBlock> malformed = Arrays.asList(null, block(null), block(""), block("Stack"), block("Nope"));

        // when
        List<Map<String, Object>> fromNull = assemble(DamiStep.PLAN, null, List.of(), EMPTY_TRIP, List.of(),
                READY);
        List<Map<String, Object>> fromEmpty = assemble(DamiStep.PLAN, List.of(), List.of(), EMPTY_TRIP, List.of(),
                READY);
        List<Map<String, Object>> fromMalformed = assemble(DamiStep.PLAN, malformed, List.of(), EMPTY_TRIP, List.of(),
                READY);

        // then
        assertThat(fromNull).isEqualTo(List.of());
        assertThat(fromEmpty).isEqualTo(List.of());
        assertThat(fromMalformed).isEqualTo(List.of());
    }

    @Test
    @DisplayName("통과한 부품이 5개가 되면 멈추고, 같은 부품은 한 번만 두되 담이에게묻기는 2개까지 둔다.")
    void assemble_capsAtFiveAndAllowsTwoAskDami() {
        // given
        List<ModelUiBlock> blocks = List.of(block("DatePicker"), block("DatePicker"), ask("질문 하나"), ask("질문 둘"),
                ask("질문 셋"), block("PrimaryButton"), block("PlanPreview"), block("CompanionPicker"));

        // when
        // 어느 단계도 5개를 채울 수 없어 단계 없이 확인한다.
        List<Map<String, Object>> messages = assembler.assemble(blocks, List.of(),
                DamiTripState.of(EMPTY_TRIP, List.of(), null), READY, null);

        // then
        List<Map<String, Object>> components = components(messages);
        assertThat(components).hasSize(6);
        assertThat(names(components)).containsExactly("Stack", "DatePicker", "AskDami", "AskDami", "PrimaryButton",
                "PlanPreview");
        assertThat(components.get(2).get("question")).isEqualTo("질문 하나");
        assertThat(components.get(3).get("question")).isEqualTo("질문 둘");
        assertThat(components.get(0).get("children")).isEqualTo(List.of("c1", "c2", "c3", "c4", "c5"));
    }

    @Test
    @DisplayName("두곳비교의 id가 실제와 맞지 않거나 이유가 규칙 밖이면 비교 부품만 버리고 나머지는 남긴다.")
    void assemble_placeCompare_rejectsInvalidPairs() {
        // given
        List<ModelUiBlock> invalid = List.of(
                compare(List.of("A"), null, null),
                compare(List.of("A", "A"), null, null),
                compare(List.of("A", "Z"), null, null),
                compare(List.of("A", "X"), null, null),
                compare(List.of("A", "D"), null, null),
                compare(List.of("A", "N"), null, null),
                compare(Arrays.asList("A", null), null, null),
                compare(List.of("A", "B", "C"), null, null),
                compare(List.of("A", "B"), "A", "가".repeat(41)),
                compare(List.of("A", "B"), "A", "주차가\n편해요"),
                compare(List.of("A", "B"), "A", "주차가\u2028편해요"));

        for (ModelUiBlock compare : invalid) {
            // when
            List<Map<String, Object>> messages = assemble(DamiStep.PLACES, List.of(compare, block("PlaceCard")),
                    List.of(place("C")), EMPTY_TRIP, List.of(), READY);

            // then
            List<Map<String, Object>> components = components(messages);
            assertThat(names(components)).as("contentIds=%s, reason=%s", compare.contentIds(), compare.reason())
                    .containsExactly("Stack", "PlaceCard");
            assertThat(dataModel(messages)).doesNotContainKey("compare");
        }
    }

    @Test
    @DisplayName("두곳비교의 추천 id가 두 곳 중 하나가 아니면 부품은 남기고 추천 id만 뺀다.")
    void assemble_placeCompare_invalidRecommendIdBecomesNull() {
        // given
        List<ModelUiBlock> blocks = List.of(compare(List.of("A", "B"), "C", "주차가 편해요"));

        // when
        List<Map<String, Object>> messages = assemble(DamiStep.PLACES, blocks, List.of(), EMPTY_TRIP, List.of(), READY);

        // then
        List<Map<String, Object>> components = components(messages);
        assertThat(names(components)).containsExactly("Stack", "PlaceCompare");
        Map<String, Object> placeCompare = components.get(1);
        assertThat(placeCompare).doesNotContainKey("recommendId");
        assertThat(placeCompare.get("placeIds")).isEqualTo(List.of("A", "B"));
        assertThat(placeCompare.get("reason")).isEqualTo("주차가 편해요");
        assertThat(placeCompare.get("facts")).isEqualTo(Map.of("@path", "/compare"));
        assertThat(eventName(placeCompare, "addAction")).isEqualTo("add_place");
        Map<String, Object> dataModel = dataModel(messages);
        assertThat(dataModel.get("compare")).isEqualTo(Map.of(
                "A", List.of("주차 가능", "휴무: 월요일"),
                "B", List.of("유모차 가능")));
        assertThat(map(dataModel.get("places")).keySet()).containsExactlyInAnyOrder("A", "B");
        assertThat(map(map(dataModel.get("places")).get("A")).get("reason")).isEqualTo("");
    }

    @Test
    @DisplayName("장소카드 목록에서는 두곳비교에 쓴 두 곳을 빼고, 남는 곳이 없으면 장소카드를 버린다.")
    void assemble_placeCardExcludesCompared() {
        // given
        List<ModelUiBlock> blocks = List.of(block("PlaceCard"), compare(List.of("A", "B"), "A", null));
        List<DamiPlace> threePlaces = List.of(place("A"), place("B"), place("C"));
        List<DamiPlace> twoPlaces = List.of(place("A"), place("B"));

        // when
        List<Map<String, Object>> withThree = assemble(DamiStep.PLACES, blocks, threePlaces, EMPTY_TRIP,
                List.of(), READY);
        List<Map<String, Object>> withTwo = assemble(DamiStep.PLACES, blocks, twoPlaces, EMPTY_TRIP,
                List.of(), READY);

        // then
        assertThat(names(components(withThree))).containsExactly("Stack", "PlaceCard", "PlaceCompare");
        Map<String, Object> placeCard = components(withThree).get(1);
        assertThat(placeCard.get("places")).isEqualTo(Map.of("@path", "/placeList"));
        assertThat(eventName(placeCard, "addAction")).isEqualTo("add_place");
        assertThat(eventName(placeCard, "addAllAction")).isEqualTo("add_all");
        assertThat(eventName(placeCard, "planAction")).isEqualTo("make_plan");
        assertThat(components(withThree).get(2).get("recommendId")).isEqualTo("A");
        Map<String, Object> dataModel = dataModel(withThree);
        assertThat(dataModel.get("placeList")).isEqualTo(List.of("C"));
        assertThat(map(dataModel.get("places")).keySet()).containsExactlyInAnyOrder("A", "B", "C");
        assertThat(map(map(dataModel.get("places")).get("C")).get("reason")).isEqualTo("C 추천 이유");

        assertThat(names(components(withTwo))).containsExactly("Stack", "PlaceCompare");
        assertThat(dataModel(withTwo)).doesNotContainKey("placeList");

        // 비교가 5개 상한에 걸려 빠지면 장소카드는 두 곳을 빼지 않는다. 상한은 단계가 없을 때만 닿는다.
        List<ModelUiBlock> compareOverLimit = List.of(block("PlaceCard"), block("DatePicker"),
                block("CompanionPicker"), ask("질문 하나"), ask("질문 둘"), block("PrimaryButton"),
                compare(List.of("A", "B"), "A", null));
        List<Map<String, Object>> overLimit = assembler.assemble(compareOverLimit, twoPlaces,
                DamiTripState.of(EMPTY_TRIP, List.of(), null), READY, null);
        assertThat(names(components(overLimit))).containsExactly("Stack", "PlaceCard", "DatePicker",
                "CompanionPicker", "AskDami", "AskDami");
        assertThat(dataModel(overLimit).get("placeList")).isEqualTo(List.of("A", "B"));
        assertThat(dataModel(overLimit)).doesNotContainKey("compare");
    }

    @Test
    @DisplayName("단계에 맞는 부품만 남긴다.")
    void assemble_keepsOnlyPartsOfStep() {
        // given
        List<ModelUiBlock> blocks = List.of(block("PlaceCard"), block("DatePicker"), block("CompanionPicker"),
                compare(List.of("A", "B"), "A", null), block("PlanPreview"), ask("1박이면 충분해?"),
                block("PrimaryButton"));
        Map<DamiStep, List<String>> expected = Map.of(
                DamiStep.REGION, List.of("Stack", "PlaceCard"),
                DamiStep.PLACES, List.of("Stack", "PlaceCard", "PlaceCompare"),
                DamiStep.DATE, List.of("Stack", "DatePicker"),
                DamiStep.CLOSED, List.of("Stack", "PlaceCard"),
                DamiStep.PLAN, List.of("Stack", "PlanPreview", "PrimaryButton"));

        for (DamiStep step : DamiStep.values()) {
            // when
            List<Map<String, Object>> messages = assemble(step, blocks, List.of(place("A"), place("B"), place("C")),
                    EMPTY_TRIP, List.of(), READY);

            // then
            assertThat(names(components(messages))).as("step=%s", step).isEqualTo(expected.get(step));
        }
    }

    @Test
    @DisplayName("동행선택은 어느 단계에서도 남기지 않는다.")
    void assemble_companionPicker_neverKept() {
        for (DamiStep step : DamiStep.values()) {
            // when
            List<Map<String, Object>> messages = assemble(step, List.of(block("CompanionPicker")), List.of(),
                    EMPTY_TRIP, List.of(), READY);

            // then
            assertThat(messages).as("step=%s", step).isEmpty();
        }
    }

    @Test
    @DisplayName("담이에게묻기는 장소 단계에서 묻기가 허용되고 장소 부품이 없는 답에만 남긴다.")
    void assemble_askDami_onlyInPlainAnswer() {
        // given
        ModelUiBlock ask = ask("1박이면 충분해?");
        List<DamiPlace> places = List.of(place("C"));
        DamiTripState state = DamiTripState.of(EMPTY_TRIP, List.of(), null);

        // when & then
        assertThat(names(components(assemble(DamiStep.PLACES, List.of(ask), places, EMPTY_TRIP, List.of(), READY))))
                .containsExactly("Stack", "AskDami");
        assertThat(names(components(assemble(DamiStep.PLACES, List.of(ask, block("PlaceCard")), places, EMPTY_TRIP,
                List.of(), READY)))).containsExactly("Stack", "PlaceCard");
        assertThat(names(components(assemble(DamiStep.PLACES, List.of(block("PlaceCard"), ask), places, EMPTY_TRIP,
                List.of(), READY)))).containsExactly("Stack", "PlaceCard");
        assertThat(names(components(assemble(DamiStep.PLACES, List.of(ask, compare(List.of("A", "B"), null, null)),
                places, EMPTY_TRIP, List.of(), READY)))).containsExactly("Stack", "PlaceCompare");
        assertThat(assembler.assemble(List.of(ask), places, state, READY,
                new DamiUiAssembler.StepUi(DamiStep.PLACES, null, false, false))).isEmpty();
        for (DamiStep step : List.of(DamiStep.REGION, DamiStep.DATE, DamiStep.CLOSED, DamiStep.PLAN)) {
            assertThat(assemble(step, List.of(ask), places, EMPTY_TRIP, List.of(), READY))
                    .as("step=%s", step).isEmpty();
        }
    }

    @Test
    @DisplayName("날짜가 없고 말한 숙박 수가 있으면 날짜선택의 trip에 시작일 없이 숙박 수만 넣는다.")
    void assemble_datePicker_carriesAskedNights() {
        // given
        DamiTripState state = DamiTripState.of(EMPTY_TRIP, List.of(), null);
        DamiUiAssembler.StepUi dateStep = new DamiUiAssembler.StepUi(DamiStep.DATE, 1, false, false);
        DamiUiAssembler.StepUi planStep = new DamiUiAssembler.StepUi(DamiStep.PLAN, 1, false, false);

        // when
        List<Map<String, Object>> withPicker = assembler.assemble(List.of(block("DatePicker")), List.of(), state,
                READY, dateStep);
        List<Map<String, Object>> withoutPicker = assembler.assemble(List.of(block("PrimaryButton")), List.of(), state,
                READY, planStep);

        // then
        assertThat(map(dataModel(withPicker).get("trip"))).containsEntry("startDate", null).containsEntry("nights", 1);
        assertThat(map(dataModel(withoutPicker).get("trip"))).containsEntry("nights", null);
    }

    @Test
    @DisplayName("날짜를 바꾸겠다고 하면 날짜가 있어도 날짜선택을 남기고 trip에는 지금 날짜를 넣는다.")
    void assemble_datePicker_keptForDateChange() {
        // given
        DamiTrip withDate = new DamiTrip("HADONG", new DamiTripDate(LocalDate.of(2026, 12, 24), 2), null, null, null,
                null, null);
        DamiTripState state = DamiTripState.of(withDate, List.of(), null);
        List<ModelUiBlock> blocks = List.of(block("DatePicker"));

        // when
        List<Map<String, Object>> change = assembler.assemble(blocks, List.of(), state, READY,
                new DamiUiAssembler.StepUi(DamiStep.DATE, 1, true, false));
        List<Map<String, Object>> keep = assemble(DamiStep.DATE, blocks, List.of(), withDate, List.of(), READY);

        // then
        assertThat(names(components(change))).containsExactly("Stack", "DatePicker");
        assertThat(map(dataModel(change).get("trip"))).containsEntry("startDate", "2026-12-24")
                .containsEntry("nights", 2);
        assertThat(keep).isEmpty();
    }

    @Test
    @DisplayName("일정 만들기 버튼은 일정을 만들 준비가 됐을 때만 남긴다.")
    void assemble_primaryButton_requiresReady() {
        // given
        List<ModelUiBlock> blocks = List.of(block("PrimaryButton"));

        // when
        List<Map<String, Object>> notReady = assemble(DamiStep.PLAN, blocks, List.of(), EMPTY_TRIP, List.of(),
                NOT_READY);
        List<Map<String, Object>> ready = assemble(DamiStep.PLAN, blocks, List.of(), EMPTY_TRIP, List.of(), READY);

        // then
        assertThat(notReady).isEmpty();
        Map<String, Object> button = components(ready).get(1);
        assertThat(button.get("intent")).isEqualTo("MAKE_PLAN");
        assertThat(eventName(button, "action")).isEqualTo("make_plan");
    }

    @Test
    @DisplayName("5개 상한은 단계에 맞는 부품만 센다.")
    void assemble_limitCountsOnlyPartsOfStep() {
        // given
        List<ModelUiBlock> blocks = List.of(ask("질문 하나"), ask("질문 둘"), block("PlaceCard"), block("PlaceCard"),
                block("PlaceCard"), block("DatePicker"));

        // when
        List<Map<String, Object>> messages = assemble(DamiStep.DATE, blocks, List.of(place("C")), EMPTY_TRIP,
                List.of(), READY);

        // then
        assertThat(names(components(messages))).containsExactly("Stack", "DatePicker");
    }

    @Test
    @DisplayName("일정미리보기는 일정을 만들 준비가 됐을 때만 남긴다.")
    void assemble_planPreview_requiresReady() {
        // given
        List<ModelUiBlock> blocks = List.of(block("PlanPreview"));

        // when
        List<Map<String, Object>> notReady = assemble(DamiStep.PLAN, blocks, List.of(), EMPTY_TRIP, List.of(),
                NOT_READY);
        List<Map<String, Object>> ready = assemble(DamiStep.PLAN, blocks, List.of(), EMPTY_TRIP, List.of(), READY);

        // then
        assertThat(notReady).isEmpty();
        assertThat(names(components(ready))).containsExactly("Stack", "PlanPreview");
        assertThat(components(ready).get(1).get("trip")).isEqualTo(Map.of("@path", "/trip"));
    }

    @Test
    @DisplayName("담이에게묻기 질문이 공백뿐이거나 줄바꿈(유니코드 줄 구분자 포함)이 있거나 30자를 넘으면 그 부품만 버린다.")
    void assemble_askDami_rules() {
        // given
        List<String> invalid = List.of(" ", "줄\n바꿈", "줄\r바꿈", "줄\u2028바꿈", "줄\u2029바꿈", "줄\u0085바꿈",
                "줄\013바꿈", "줄\f바꿈", "가".repeat(31));

        for (String question : invalid) {
            // when
            List<Map<String, Object>> messages = assemble(DamiStep.PLACES, List.of(ask(question), ask("괜찮아?")),
                    List.of(), EMPTY_TRIP, List.of(), READY);

            // then
            assertThat(names(components(messages))).as("question=%s", question)
                    .containsExactly("Stack", "AskDami");
            assertThat(components(messages).get(1).get("question")).isEqualTo("괜찮아?");
        }
        List<Map<String, Object>> thirty = assemble(DamiStep.PLACES, List.of(ask("  " + "가".repeat(30) + "  ")),
                List.of(), EMPTY_TRIP, List.of(), READY);
        assertThat(components(thirty).get(1).get("question")).isEqualTo("가".repeat(30));
    }

    @Test
    @DisplayName("담이에게묻기 질문이 앞서 남긴 질문과 같으면 중복으로 버린다.")
    void assemble_askDami_dropsIdenticalQuestion() {
        // given
        List<ModelUiBlock> blocks = List.of(ask("1박이면 충분해?"), ask("  1박이면 충분해?  "), ask("2박은 어때?"));

        // when
        List<Map<String, Object>> messages = assemble(DamiStep.PLACES, blocks, List.of(), EMPTY_TRIP, List.of(), READY);

        // then
        List<Map<String, Object>> components = components(messages);
        assertThat(names(components)).containsExactly("Stack", "AskDami", "AskDami");
        assertThat(components.get(1).get("question")).isEqualTo("1박이면 충분해?");
        assertThat(components.get(2).get("question")).isEqualTo("2박은 어때?");
    }

    @Test
    @DisplayName("contentId가 없거나 빈 장소는 예외 없이 장소카드 목록에서 건너뛴다.")
    void assemble_placeCard_skipsPlacesWithoutContentId() {
        // given
        DamiPlace nullId = placeWithId(null);
        DamiPlace blankId = placeWithId("  ");
        List<DamiPlace> places = Arrays.asList(nullId, blankId, place("C"));

        // when
        List<Map<String, Object>> withCompare = assemble(DamiStep.PLACES,
                List.of(block("PlaceCard"), compare(List.of("A", "B"), null, null)), places, EMPTY_TRIP, List.of(),
                READY);
        List<Map<String, Object>> cardOnly = assemble(DamiStep.PLACES, List.of(block("PlaceCard")), places, EMPTY_TRIP,
                List.of(), READY);
        List<Map<String, Object>> onlyInvalid = assemble(DamiStep.PLACES,
                List.of(block("PlaceCard"), compare(List.of("A", "B"), null, null)), List.of(nullId, blankId),
                EMPTY_TRIP, List.of(), READY);

        // then
        assertThat(names(components(withCompare))).containsExactly("Stack", "PlaceCard", "PlaceCompare");
        assertThat(dataModel(withCompare).get("placeList")).isEqualTo(List.of("C"));
        assertThat(dataModel(cardOnly).get("placeList")).isEqualTo(List.of("C"));
        assertThat(map(dataModel(cardOnly).get("places")).keySet()).containsExactly("C");
        assertThat(names(components(onlyInvalid))).containsExactly("Stack", "PlaceCompare");
    }

    @Test
    @DisplayName("데이터 모델의 trip은 이번 턴 action을 적용한 뒤의 지역·날짜·동행·이동수단이다.")
    void assemble_dataModelTripReflectsActions() {
        // given
        List<DamiAction> actions = List.of(new DamiAction(DamiActionType.SET_TRIP_DATE, null,
                LocalDate.of(2026, 12, 20), 1, null, null, null, null, null, null, null));
        List<ModelUiBlock> blocks = List.of(block("PrimaryButton"));

        // when
        List<Map<String, Object>> before = assemble(DamiStep.PLAN, blocks, List.of(), EMPTY_TRIP,
                List.of(), READY);
        List<Map<String, Object>> after = assemble(DamiStep.PLAN, blocks, List.of(), EMPTY_TRIP, actions, READY);

        // then
        Map<String, Object> tripBefore = map(dataModel(before).get("trip"));
        assertThat(tripBefore).containsEntry("startDate", null).containsEntry("nights", null);
        Map<String, Object> trip = map(dataModel(after).get("trip"));
        assertThat(trip.get("startDate")).isEqualTo("2026-12-20");
        assertThat(trip.get("nights")).isEqualTo(1);
        assertThat(trip.get("region")).isEqualTo("HADONG");
        assertThat(trip.get("travelModes")).isEqualTo(List.of("CAR"));
        assertThat(trip).containsEntry("companion", null);
    }

    @Test
    @DisplayName("지역·이동수단·동행 action도 데이터 모델의 trip에 반영한다.")
    void assemble_dataModelTripAppliesRegionModesAndCompanionClear() {
        // given
        DamiTrip trip = new DamiTrip("HADONG", new DamiTripDate(LocalDate.of(2026, 12, 24), 2),
                TravelCondition.WITH_CHILD, null, List.of(TravelMode.CAR), null, null);
        List<DamiAction> actions = List.of(
                new DamiAction(DamiActionType.SET_REGION, "YEONGJU", null, null, null, null, null, null, null, null,
                        null),
                new DamiAction(DamiActionType.SET_COMPANION, null, null, null, null, null, null, null, null, null,
                        null),
                new DamiAction(DamiActionType.SET_TRAVEL_MODES, null, null, null, null, null,
                        List.of(TravelMode.TRANSIT), null, null, null, null));

        // when
        List<Map<String, Object>> messages = assemble(DamiStep.PLAN, List.of(block("PrimaryButton")), List.of(), trip,
                actions, READY);
        List<Map<String, Object>> setParents = assemble(DamiStep.PLAN, List.of(block("PrimaryButton")), List.of(),
                EMPTY_TRIP, List.of(new DamiAction(DamiActionType.SET_COMPANION, null, null, null,
                        TravelCondition.WITH_PARENTS, null, null, null, null, null, null)), READY);

        // then
        Map<String, Object> tripModel = map(dataModel(messages).get("trip"));
        assertThat(tripModel.get("region")).isEqualTo("YEONGJU");
        assertThat(tripModel.get("startDate")).isEqualTo("2026-12-24");
        assertThat(tripModel.get("nights")).isEqualTo(2);
        assertThat(tripModel).containsEntry("companion", null);
        assertThat(tripModel.get("travelModes")).isEqualTo(List.of("TRANSIT"));
        assertThat(map(dataModel(setParents).get("trip")).get("companion")).isEqualTo("WITH_PARENTS");
    }

    @Test
    @DisplayName("날짜선택은 action을 적용한 뒤 날짜가 있으면 버린다.")
    void assemble_datePicker_droppedWhenTripDateKnown() {
        // given
        List<ModelUiBlock> blocks = List.of(block("DatePicker"));
        DamiTrip withDate = new DamiTrip("HADONG", new DamiTripDate(LocalDate.of(2026, 12, 24), 0), null, null, null, null,
                null);
        List<DamiAction> setDate = List.of(new DamiAction(DamiActionType.SET_TRIP_DATE, null,
                LocalDate.of(2026, 12, 20), 1, null, null, null, null, null, null, null));

        // when & then
        assertThat(assemble(DamiStep.DATE, blocks, List.of(), withDate, List.of(), READY)).isEmpty();
        assertThat(assemble(DamiStep.DATE, blocks, List.of(), EMPTY_TRIP, setDate, READY)).isEmpty();
        assertThat(names(components(assemble(DamiStep.DATE, blocks, List.of(), EMPTY_TRIP, List.of(), READY))))
                .containsExactly("Stack", "DatePicker");
    }

    private List<Map<String, Object>> assemble(DamiStep step, List<ModelUiBlock> blocks, List<DamiPlace> places,
                                               DamiTrip trip, List<DamiAction> actions,
                                               DamiReadiness.Result readiness) {
        return assembler.assemble(blocks, places, DamiTripState.of(trip, actions, null), readiness,
                new DamiUiAssembler.StepUi(step, null, false, true));
    }

    // --- fixtures ---

    private void putContent(String id, Region region, DataStatus status) {
        contents.put(id, TravelContent.builder().sourceContentId(id).contentTypeId("12").title(id + " 장소")
                .region(region).category(ContentCategory.ATTRACTION).latitude(35.0).longitude(127.7)
                .dataStatus(status).build());
    }

    private void putDetail(String id, String restDate) {
        ContentDetail detail = ContentDetail.builder().restDate(restDate).build();
        ReflectionTestUtils.setField(detail, "sourceContentId", id);
        details.put(id, detail);
    }

    private static <T> List<T> found(Iterable<String> ids, Map<String, T> store) {
        return StreamSupport.stream(ids.spliterator(), false).filter(store::containsKey).map(store::get).toList();
    }

    private DamiPlace place(String id) {
        return new DamiPlace(ContentSummaries.fromEntity(contents.get(id)).orElseThrow(), id + " 추천 이유");
    }

    private static DamiPlace placeWithId(String id) {
        TravelContent content = TravelContent.builder().sourceContentId(id).contentTypeId("12").title("이름만 있는 장소")
                .region(Region.HADONG).category(ContentCategory.ATTRACTION).latitude(35.0).longitude(127.7)
                .dataStatus(DataStatus.ACTIVE).build();
        return new DamiPlace(ContentSummaries.fromEntity(content).orElseThrow(), "이유");
    }

    private static ModelUiBlock block(String component) {
        return new ModelUiBlock(component, null, null, null, null);
    }

    private static ModelUiBlock ask(String question) {
        return new ModelUiBlock("AskDami", null, null, null, question);
    }

    private static ModelUiBlock compare(List<String> ids, String recommendId, String reason) {
        return new ModelUiBlock("PlaceCompare", ids, recommendId, reason, null);
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> map(Object value) {
        return (Map<String, Object>) value;
    }

    @SuppressWarnings("unchecked")
    static List<Map<String, Object>> components(List<Map<String, Object>> messages) {
        assertThat(messages).hasSize(1);
        return (List<Map<String, Object>>) map(messages.get(0).get("createSurface")).get("components");
    }

    static Map<String, Object> dataModel(List<Map<String, Object>> messages) {
        assertThat(messages).hasSize(1);
        return map(map(messages.get(0).get("createSurface")).get("dataModel"));
    }

    private static List<String> names(List<Map<String, Object>> components) {
        List<String> names = new ArrayList<>();
        components.forEach(c -> names.add((String) c.get("component")));
        return names;
    }

    private static Object eventName(Map<String, Object> component, String actionKey) {
        return map(map(component.get(actionKey)).get("event")).get("name");
    }
}
