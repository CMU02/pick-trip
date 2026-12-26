package travel_agency.pick_trip.domain.dami.ui;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyIterable;
import static org.mockito.BDDMockito.given;
import static org.mockito.Mockito.mock;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.StreamSupport;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;
import travel_agency.pick_trip.domain.content.entity.ContentCategory;
import travel_agency.pick_trip.domain.content.entity.ContentDetail;
import travel_agency.pick_trip.domain.content.entity.DataStatus;
import travel_agency.pick_trip.domain.content.entity.FamilyTag;
import travel_agency.pick_trip.domain.content.entity.TravelContent;
import travel_agency.pick_trip.domain.content.entity.WalkingLevel;
import travel_agency.pick_trip.domain.content.repository.ContentDetailRepository;
import travel_agency.pick_trip.domain.content.repository.TravelContentRepository;
import travel_agency.pick_trip.domain.content.service.ContentSummaries;
import travel_agency.pick_trip.domain.content.service.ContentTraitService;
import travel_agency.pick_trip.domain.content.service.ContentTraits;
import travel_agency.pick_trip.domain.dami.dto.request.DamiTrip;
import travel_agency.pick_trip.domain.dami.dto.request.DamiTripDate;
import travel_agency.pick_trip.domain.dami.dto.response.DamiPlace;
import travel_agency.pick_trip.domain.dami.dto.response.DamiStep;
import travel_agency.pick_trip.domain.dami.service.DamiReadiness;
import travel_agency.pick_trip.domain.dami.service.DamiTripState;
import travel_agency.pick_trip.domain.itinerary.scheduling.TravelMode;
import travel_agency.pick_trip.domain.region.Region;
import travel_agency.pick_trip.infra.ai.dami.DamiModelReply.ModelUiBlock;
import tools.jackson.databind.json.JsonMapper;

class DamiUiConformanceTest {

    private static final JsonMapper MAPPER = JsonMapper.builder().build();

    @Test
    @DisplayName("부품 7종이 모두 나오도록 조립한 메시지는 우리 카탈로그 기준 A2UI v1.0 메시지 스키마를 통과한다.")
    void assembled_allComponents_conformToV1Schema() {
        // given
        Map<String, TravelContent> contents = Map.of(
                "A", content("A"), "B", content("B"), "C", content("C"));
        ContentDetail detailA = ContentDetail.builder().restDate("매주 월요일").build();
        ReflectionTestUtils.setField(detailA, "sourceContentId", "A");
        TravelContentRepository contentRepository = mock(TravelContentRepository.class);
        ContentDetailRepository detailRepository = mock(ContentDetailRepository.class);
        ContentTraitService traitService = mock(ContentTraitService.class);
        given(contentRepository.findAllById(anyIterable())).willAnswer(inv -> StreamSupport
                .stream(((Iterable<String>) inv.getArgument(0)).spliterator(), false)
                .filter(contents::containsKey).map(contents::get).toList());
        given(detailRepository.findAllById(anyIterable())).willReturn(List.of(detailA));
        given(traitService.findTraits(any())).willReturn(Map.of(
                "B", new ContentTraits(WalkingLevel.EASY, null, Set.of(FamilyTag.PARKING))));
        DamiUiAssembler assembler = new DamiUiAssembler(contentRepository, detailRepository, traitService);

        List<ModelUiBlock> blocks = List.of(
                new ModelUiBlock("PlaceCard", null, null, null, null),
                new ModelUiBlock("DatePicker", null, null, null, null),
                new ModelUiBlock("CompanionPicker", null, null, null, null),
                new ModelUiBlock("PlaceCompare", List.of("A", "B"), "A", "아이와 걷기 편해요", null),
                new ModelUiBlock("PlanPreview", null, null, null, null));
        List<ModelUiBlock> restBlocks = List.of(
                new ModelUiBlock("AskDami", null, null, null, "1박이면 충분해?"),
                new ModelUiBlock("PrimaryButton", null, null, null, null));
        List<DamiPlace> places = List.of(place(contents.get("A")), place(contents.get("B")), place(contents.get("C")));
        // 날짜선택은 날짜가 없을 때만 남으므로 날짜가 있는 상태는 두 번째 조립에서 확인한다.
        DamiTrip withoutDate = new DamiTrip("HADONG", null, null, null, List.of(TravelMode.CAR), null, null);
        DamiTrip withDate = new DamiTrip("HADONG", new DamiTripDate(LocalDate.of(2026, 12, 20), 1), null, null,
                List.of(TravelMode.CAR), null, null);
        DamiReadiness.Result ready = new DamiReadiness.Result(List.of(), true);

        // when
        // 한 surface에는 5개까지만 들어가므로 7종을 두 번에 나눠 조립한다.
        // 동행선택은 어느 단계에도 없지만 예전 앱을 위해 카탈로그에 남아 있어, 단계 없이 조립해 확인한다.
        List<Map<String, Object>> first = assembler.assemble(blocks, places,
                DamiTripState.of(withoutDate, List.of(), null), ready, null);
        List<Map<String, Object>> second = assembler.assemble(restBlocks, places,
                DamiTripState.of(withDate, List.of(), null), ready, null);
        List<String> firstErrors = A2uiSchemas.validateMessages(MAPPER.writeValueAsString(first));
        List<String> secondErrors = A2uiSchemas.validateMessages(MAPPER.writeValueAsString(second));

        // then
        assertThat(DamiUiAssemblerTest.components(first)).hasSize(6);
        assertThat(DamiUiAssemblerTest.components(second)).hasSize(3);
        assertThat(firstErrors).isEmpty();
        assertThat(secondErrors).isEmpty();
    }

    @Test
    @DisplayName("추천 id와 이유가 없는 두곳비교는 두 키를 null로 두지 않고 빼서 A2UI v1.0 메시지 스키마를 통과한다.")
    void assembled_placeCompareWithoutOptionalKeys_conformsToV1Schema() {
        // given
        Map<String, TravelContent> contents = Map.of("A", content("A"), "B", content("B"));
        TravelContentRepository contentRepository = mock(TravelContentRepository.class);
        ContentDetailRepository detailRepository = mock(ContentDetailRepository.class);
        ContentTraitService traitService = mock(ContentTraitService.class);
        given(contentRepository.findAllById(anyIterable())).willAnswer(inv -> StreamSupport
                .stream(((Iterable<String>) inv.getArgument(0)).spliterator(), false)
                .filter(contents::containsKey).map(contents::get).toList());
        given(detailRepository.findAllById(anyIterable())).willReturn(List.of());
        given(traitService.findTraits(any())).willReturn(Map.of());
        DamiUiAssembler assembler = new DamiUiAssembler(contentRepository, detailRepository, traitService);
        List<ModelUiBlock> blocks = List.of(new ModelUiBlock("PlaceCompare", List.of("A", "B"), null, null, null));
        DamiTrip trip = new DamiTrip("HADONG", null, null, null, List.of(TravelMode.CAR), null, null);

        // when
        List<Map<String, Object>> messages = assembler.assemble(blocks, List.of(),
                DamiTripState.of(trip, List.of(), null), new DamiReadiness.Result(List.of(), true),
                new DamiUiAssembler.StepUi(DamiStep.PLACES, null, false, false));
        List<String> errors = A2uiSchemas.validateMessages(MAPPER.writeValueAsString(messages));

        // then
        Map<String, Object> placeCompare = DamiUiAssemblerTest.components(messages).get(1);
        assertThat(placeCompare.get("component")).isEqualTo("PlaceCompare");
        assertThat(placeCompare).doesNotContainKeys("recommendId", "reason");
        assertThat(errors).isEmpty();
    }

    @Test
    @DisplayName("시작일 없이 숙박 수만 있는 날짜선택 데이터 모델도 A2UI v1.0 메시지 스키마를 통과한다.")
    void assembled_datePickerWithNightsOnly_conformsToV1Schema() {
        // given
        DamiUiAssembler assembler = new DamiUiAssembler(mock(TravelContentRepository.class),
                mock(ContentDetailRepository.class), mock(ContentTraitService.class));
        DamiTrip trip = new DamiTrip("HADONG", null, null, null, List.of(TravelMode.CAR), null, null);
        List<ModelUiBlock> blocks = List.of(new ModelUiBlock("DatePicker", null, null, null, null));

        // when
        List<Map<String, Object>> messages = assembler.assemble(blocks, List.of(),
                DamiTripState.of(trip, List.of(), null), new DamiReadiness.Result(List.of(), false),
                new DamiUiAssembler.StepUi(DamiStep.DATE, 1, false, false));
        List<String> errors = A2uiSchemas.validateMessages(MAPPER.writeValueAsString(messages));

        // then
        Map<?, ?> tripModel = (Map<?, ?>) DamiUiAssemblerTest.dataModel(messages).get("trip");
        assertThat(tripModel.get("startDate")).isNull();
        assertThat(tripModel.get("nights")).isEqualTo(1);
        assertThat(errors).isEmpty();
    }

    private static TravelContent content(String id) {
        return TravelContent.builder().sourceContentId(id).contentTypeId("12").title(id + " 장소")
                .region(Region.HADONG).category(ContentCategory.NATURE).latitude(35.0).longitude(127.7)
                .firstImage("https://example.com/" + id + ".jpg").dataStatus(DataStatus.ACTIVE).build();
    }

    private static DamiPlace place(TravelContent content) {
        return new DamiPlace(ContentSummaries.fromEntity(content).orElseThrow(), "추천 이유");
    }
}
