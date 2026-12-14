package travel_agency.pick_trip.domain.dami.service;

import travel_agency.pick_trip.domain.basket.entity.Priority;
import java.time.LocalTime;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.Test;
import travel_agency.pick_trip.domain.basket.entity.TravelCondition;
import travel_agency.pick_trip.domain.content.entity.ContentCategory;
import travel_agency.pick_trip.domain.content.entity.DataStatus;
import travel_agency.pick_trip.domain.content.entity.TravelContent;
import travel_agency.pick_trip.domain.content.repository.TravelContentRepository;
import travel_agency.pick_trip.domain.dami.dto.request.DamiBasketItem;
import travel_agency.pick_trip.domain.dami.dto.request.DamiTrip;
import travel_agency.pick_trip.domain.dami.dto.response.DamiAction;
import travel_agency.pick_trip.domain.dami.dto.response.DamiActionType;
import travel_agency.pick_trip.domain.itinerary.scheduling.TravelMode;
import travel_agency.pick_trip.domain.region.Region;

class DamiActionValidatorTest {

    private static final LocalDate TODAY = LocalDate.of(2026, 12, 12);

    private final TravelContentRepository repository = mock(TravelContentRepository.class);
    private final DamiActionValidator validator = new DamiActionValidator(repository);

    private static DamiTrip trip(String region, String... basketIds) {
        List<DamiBasketItem> basket = java.util.Arrays.stream(basketIds)
                .map(id -> new DamiBasketItem(id, null, null, null)).toList();
        return new DamiTrip(region, null, null, null, null, null, basket);
    }

    private static DamiAction of(DamiActionType type) {
        return new DamiAction(type, null, null, null, null, null, null, null, null, null, null);
    }

    private static DamiAction tripDate(LocalDate start, int nights) {
        return new DamiAction(DamiActionType.SET_TRIP_DATE, null, start, nights, null, null, null, null, null, null, null);
    }

    private static DamiAction ids(DamiActionType type, String... ids) {
        return new DamiAction(type, null, null, null, null, null, null, List.of(ids), null, null, null);
    }

    private static TravelContent content(String id, Region region, DataStatus status) {
        return TravelContent.builder().sourceContentId(id).title(id).region(region).dataStatus(status)
                .category(ContentCategory.NATURE).contentTypeId("12").latitude(35.0).longitude(127.0).build();
    }

    /** 좌표가 없어 카드(ContentSummaries)로 만들 수 없는 장소. */
    private static TravelContent uncardable(String id, Region region) {
        return TravelContent.builder().sourceContentId(id).title(id).region(region).dataStatus(DataStatus.ACTIVE)
                .category(ContentCategory.NATURE).contentTypeId("12").build();
    }

    private static String[] basketOf(int n) {
        return java.util.stream.IntStream.range(0, n).mapToObj(i -> "b" + i).toArray(String[]::new);
    }

    /** 요청한 id만 돌려준다. 바구니 조회와 ADD 조회가 서로의 결과를 받지 않게 한다. */
    private void stubContents(TravelContent... contents) {
        when(repository.findAllById(any())).thenAnswer(inv -> {
            Iterable<?> ids = inv.getArgument(0);
            var wanted = new java.util.HashSet<Object>();
            ids.forEach(wanted::add);
            return java.util.Arrays.stream(contents).filter(c -> wanted.contains(c.getSourceContentId())).toList();
        });
    }

    @Test
    void setTripDate_pastStart_dropped() {
        assertThat(validator.validate(List.of(tripDate(LocalDate.of(2026, 12, 11), 1)), trip(null), TODAY)).isEmpty();
    }

    @Test
    void setTripDate_31Nights_dropped() {
        assertThat(validator.validate(List.of(tripDate(TODAY, 31)), trip(null), TODAY)).isEmpty();
    }

    @Test
    void setTripDate_todayAnd0Nights_kept() {
        assertThat(validator.validate(List.of(tripDate(TODAY, 0)), trip(null), TODAY)).hasSize(1);
    }

    @Test
    void setCompanion_styleValue_dropped() {
        DamiAction a = new DamiAction(DamiActionType.SET_COMPANION, null, null, null,
                TravelCondition.LESS_WALKING, null, null, null, null, null, null);
        assertThat(validator.validate(List.of(a), trip(null), TODAY)).isEmpty();
    }

    @Test
    void setCompanion_null_kept() {
        assertThat(validator.validate(List.of(of(DamiActionType.SET_COMPANION)), trip(null), TODAY)).hasSize(1);
    }

    @Test
    void setStyles_companionValue_dropped_emptyKept() {
        DamiAction bad = new DamiAction(DamiActionType.SET_STYLES, null, null, null, null,
                List.of(TravelCondition.WITH_CHILD), null, null, null, null, null);
        DamiAction empty = new DamiAction(DamiActionType.SET_STYLES, null, null, null, null, List.of(), null, null, null, null, null);
        assertThat(validator.validate(List.of(bad), trip(null), TODAY)).isEmpty();
        assertThat(validator.validate(List.of(empty), trip(null), TODAY)).hasSize(1);
    }

    @Test
    void setTravelModes_empty_dropped() {
        DamiAction a = new DamiAction(DamiActionType.SET_TRAVEL_MODES, null, null, null, null, null, List.of(), null, null, null, null);
        DamiAction ok = new DamiAction(DamiActionType.SET_TRAVEL_MODES, null, null, null, null, null,
                List.of(TravelMode.CAR), null, null, null, null);
        assertThat(validator.validate(List.of(a), trip(null), TODAY)).isEmpty();
        assertThat(validator.validate(List.of(ok), trip(null), TODAY)).hasSize(1);
    }

    @Test
    void setRegion_unknown_dropped_andLowercaseNormalized() {
        DamiAction bad = new DamiAction(DamiActionType.SET_REGION, "BUSAN", null, null, null, null, null, null, null, null, null);
        DamiAction lower = new DamiAction(DamiActionType.SET_REGION, "hadong", null, null, null, null, null, null, null, null, null);
        assertThat(validator.validate(List.of(bad), trip(null), TODAY)).isEmpty();
        assertThat(validator.validate(List.of(lower), trip(null), TODAY)).extracting(DamiAction::region)
                .containsExactly("HADONG");
    }

    @Test
    void removePlace_notInBasket_dropped() {
        assertThat(validator.validate(List.of(ids(DamiActionType.REMOVE_PLACE, "x")), trip(null, "a"), TODAY)).isEmpty();
        assertThat(validator.validate(List.of(ids(DamiActionType.REMOVE_PLACE, "a")), trip(null, "a"), TODAY)).hasSize(1);
    }

    @Test
    void addPlaces_unknownOrInactiveId_dropped() {
        stubContents(content("ok", Region.HADONG, DataStatus.ACTIVE), content("old", Region.HADONG, DataStatus.DELETED));
        List<DamiAction> result = validator.validate(
                List.of(ids(DamiActionType.ADD_PLACES, "ok", "ghost", "old")), trip("HADONG"), TODAY);
        assertThat(result).hasSize(1);
        assertThat(result.get(0).contentIds()).containsExactly("ok");
    }

    @Test
    void addPlaces_otherRegionWithFilledBasket_dropped() {
        stubContents(content("y", Region.YEONGJU, DataStatus.ACTIVE));
        assertThat(validator.validate(List.of(ids(DamiActionType.ADD_PLACES, "y")), trip("HADONG", "a"), TODAY)).isEmpty();
    }

    @Test
    void addPlaces_otherRegionWithEmptyBasket_addsSetRegion() {
        stubContents(content("y", Region.YEONGJU, DataStatus.ACTIVE));
        List<DamiAction> result = validator.validate(List.of(ids(DamiActionType.ADD_PLACES, "y")), trip("HADONG"), TODAY);
        assertThat(result).extracting(DamiAction::type)
                .containsExactly(DamiActionType.SET_REGION, DamiActionType.ADD_PLACES);
        assertThat(result.get(0).region()).isEqualTo("YEONGJU");
    }

    @Test
    void addPlaces_basketRegionDecides_notTripRegion() {
        // trip.region은 영주지만 바구니에는 하동 장소가 있다. 영주 장소를 담으면 바구니가 섞인다.
        stubContents(content("h", Region.HADONG, DataStatus.ACTIVE), content("y", Region.YEONGJU, DataStatus.ACTIVE),
                content("h2", Region.HADONG, DataStatus.ACTIVE));
        assertThat(validator.validate(List.of(ids(DamiActionType.ADD_PLACES, "y")), trip("YEONGJU", "h"), TODAY))
                .isEmpty();

        // 바구니와 같은 지역이면 담되, 바구니를 비우는 SET_REGION은 만들지 않는다.
        assertThat(validator.validate(List.of(ids(DamiActionType.ADD_PLACES, "h2")), trip("YEONGJU", "h"), TODAY))
                .extracting(DamiAction::type).containsExactly(DamiActionType.ADD_PLACES);
    }

    @Test
    void addPlaces_basketContentsUnknownOrMixed_fallsBackToTripRegion() {
        stubContents(content("h", Region.HADONG, DataStatus.ACTIVE), content("y", Region.YEONGJU, DataStatus.ACTIVE),
                content("h2", Region.HADONG, DataStatus.ACTIVE));
        assertThat(validator.validate(List.of(ids(DamiActionType.ADD_PLACES, "h2")), trip("HADONG", "h", "y"), TODAY))
                .extracting(DamiAction::type).containsExactly(DamiActionType.ADD_PLACES);
        assertThat(validator.validate(List.of(ids(DamiActionType.ADD_PLACES, "h2")), trip("YEONGJU", "ghost"), TODAY))
                .isEmpty();
    }

    @Test
    void addPlaces_sameTurnSetRegionReplacedByCurrentRegion_setRegionRemoved() {
        // 모델이 다른 지역으로 바꾸자 했지만 담는 장소가 지금 지역이면 지역 변경은 없다.
        stubContents(content("h", Region.HADONG, DataStatus.ACTIVE));
        DamiAction setYeongju = new DamiAction(DamiActionType.SET_REGION, "YEONGJU", null, null, null, null, null, null, null, null, null);
        assertThat(validator.validate(List.of(setYeongju, ids(DamiActionType.ADD_PLACES, "h")), trip("HADONG", "a"), TODAY))
                .extracting(DamiAction::type).containsExactly(DamiActionType.ADD_PLACES);
    }

    @Test
    void addPlaces_mixedRegions_dropped() {
        stubContents(content("h", Region.HADONG, DataStatus.ACTIVE), content("y", Region.YEONGJU, DataStatus.ACTIVE));
        assertThat(validator.validate(List.of(ids(DamiActionType.ADD_PLACES, "h", "y")), trip(null), TODAY)).isEmpty();
    }

    @Test
    void addPlaces_withSameTurnSetRegion_usesItAsBaseAndReplacesOnMismatch() {
        stubContents(content("y", Region.YEONGJU, DataStatus.ACTIVE));
        DamiAction setHadong = new DamiAction(DamiActionType.SET_REGION, "HADONG", null, null, null, null, null, null, null, null, null);
        List<DamiAction> result = validator.validate(
                List.of(setHadong, ids(DamiActionType.ADD_PLACES, "y")), trip(null, "a"), TODAY);
        assertThat(result).extracting(DamiAction::region).containsExactly("YEONGJU", null);
    }

    @Test
    void actions_sortedByApplyOrder() {
        stubContents(content("h", Region.HADONG, DataStatus.ACTIVE));
        List<DamiAction> in = List.of(ids(DamiActionType.ADD_PLACES, "h"), of(DamiActionType.SET_COMPANION),
                tripDate(TODAY, 1),
                new DamiAction(DamiActionType.SET_REGION, "HADONG", null, null, null, null, null, null, null, null, null));
        assertThat(validator.validate(in, trip(null), TODAY)).extracting(DamiAction::type).containsExactly(
                DamiActionType.SET_REGION, DamiActionType.SET_TRIP_DATE, DamiActionType.SET_COMPANION,
                DamiActionType.ADD_PLACES);
    }

    @Test
    void duplicateAddPlaces_merged() {
        stubContents(content("a", Region.HADONG, DataStatus.ACTIVE), content("b", Region.HADONG, DataStatus.ACTIVE));
        List<DamiAction> result = validator.validate(
                List.of(ids(DamiActionType.ADD_PLACES, "a"), ids(DamiActionType.ADD_PLACES, "b")), trip("HADONG"), TODAY);
        assertThat(result).hasSize(1);
        assertThat(result.get(0).contentIds()).containsExactly("a", "b");
    }

    @Test
    void nullType_dropped() {
        assertThat(validator.validate(List.of(of(null)), trip(null), TODAY)).isEmpty();
    }

    @Test
    void removePlace_nullElementWithNullBasket_dropped() {
        List<String> withNull = new java.util.ArrayList<>();
        withNull.add(null);
        DamiAction a = new DamiAction(DamiActionType.REMOVE_PLACE, null, null, null, null, null, null, withNull, null, null, null);
        DamiTrip nullBasket = new DamiTrip(null, null, null, null, null, null, null);
        assertThat(validator.validate(List.of(a), nullBasket, TODAY)).isEmpty();
    }

    @Test
    void removePlace_empty_dropped_andMerged() {
        assertThat(validator.validate(List.of(ids(DamiActionType.REMOVE_PLACE)), trip(null, "a"), TODAY)).isEmpty();
        List<DamiAction> merged = validator.validate(List.of(ids(DamiActionType.REMOVE_PLACE, "a"),
                ids(DamiActionType.REMOVE_PLACE, "b", "a")), trip(null, "a", "b"), TODAY);
        assertThat(merged).hasSize(1);
        assertThat(merged.get(0).contentIds()).containsExactly("a", "b");
    }

    @Test
    void passThroughActions_stripForeignFields() {
        DamiAction a = new DamiAction(DamiActionType.SET_COMPANION, "HADONG", TODAY, 3,
                TravelCondition.WITH_CHILD, List.of(TravelCondition.FOOD_FOCUSED), List.of(TravelMode.CAR), List.of("x"), null, null, null);
        assertThat(validator.validate(List.of(a), trip(null), TODAY)).containsExactly(
                new DamiAction(DamiActionType.SET_COMPANION, null, null, null, TravelCondition.WITH_CHILD,
                        null, null, null, null, null, null));
    }

    @Test
    void sameTypeNonMerge_lastWins_andNullModesDropped_dedupe() {
        List<DamiAction> result = validator.validate(List.of(tripDate(TODAY, 1), tripDate(TODAY.plusDays(2), 3)),
                trip(null), TODAY);
        assertThat(result).hasSize(1);
        assertThat(result.get(0).nights()).isEqualTo(3);

        List<TravelMode> withNull = new java.util.ArrayList<>(List.of(TravelMode.CAR));
        withNull.add(null);
        DamiAction bad = new DamiAction(DamiActionType.SET_TRAVEL_MODES, null, null, null, null, null, withNull, null, null, null, null);
        DamiAction dup = new DamiAction(DamiActionType.SET_TRAVEL_MODES, null, null, null, null, null,
                List.of(TravelMode.CAR, TravelMode.CAR), null, null, null, null);
        assertThat(validator.validate(List.of(bad), trip(null), TODAY)).isEmpty();
        assertThat(validator.validate(List.of(dup), trip(null), TODAY).get(0).travelModes())
                .containsExactly(TravelMode.CAR);
    }

    @Test
    void setRegion_sameAsTripRegion_droppedAndBasketFilledRuleApplies() {
        stubContents(content("y", Region.YEONGJU, DataStatus.ACTIVE));
        DamiAction same = new DamiAction(DamiActionType.SET_REGION, "hadong", null, null, null, null, null, null, null, null, null);
        assertThat(validator.validate(List.of(same, ids(DamiActionType.ADD_PLACES, "y")),
                trip("HADONG", "a"), TODAY)).isEmpty();
        assertThat(validator.validate(List.of(same), trip("HADONG"), TODAY)).isEmpty();
    }

    @Test
    void addPlaces_nullIdsRemoved_andQueriedIdsVerified() {
        stubContents(content("ok", Region.HADONG, DataStatus.ACTIVE));
        List<String> withNull = new java.util.ArrayList<>(List.of("ok"));
        withNull.add(null);
        DamiAction a = new DamiAction(DamiActionType.ADD_PLACES, null, null, null, null, null, null, withNull, null, null, null);
        assertThat(validator.validate(List.of(a), trip("HADONG"), TODAY).get(0).contentIds()).containsExactly("ok");
        org.mockito.Mockito.verify(repository).findAllById(List.of("ok"));
    }

    @Test
    void addPlaces_cappedAt30WithBasket() {
        String[] basket = java.util.stream.IntStream.range(0, 29).mapToObj(i -> "b" + i).toArray(String[]::new);
        stubContents(content("a", Region.HADONG, DataStatus.ACTIVE));
        List<DamiAction> result = validator.validate(
                List.of(ids(DamiActionType.ADD_PLACES, "a", "b0", "c")), trip("HADONG", basket), TODAY);
        // b0는 이미 바구니에 있어 빠진다. 남은 자리(1)는 조회 뒤에 요청 순서로 채우므로 a만 들어간다.
        org.mockito.Mockito.verify(repository).findAllById(List.of("a", "c"));
        assertThat(result.get(0).contentIds()).containsExactly("a");
    }

    @Test
    void addPlaces_idsAlreadyInBasket_removedAndEmptyDropped() {
        stubContents(content("n", Region.HADONG, DataStatus.ACTIVE));
        List<DamiAction> result = validator.validate(
                List.of(ids(DamiActionType.ADD_PLACES, "a", "n")), trip("HADONG", "a"), TODAY);
        assertThat(result.get(0).contentIds()).containsExactly("n");
        assertThat(validator.validate(List.of(ids(DamiActionType.ADD_PLACES, "a")), trip("HADONG", "a"), TODAY))
                .isEmpty();
    }

    @Test
    void addPlaces_fullBasketWithSetRegion_basketCountsAsEmpty() {
        stubContents(content("y1", Region.YEONGJU, DataStatus.ACTIVE), content("y2", Region.YEONGJU, DataStatus.ACTIVE));
        DamiAction setYeongju = new DamiAction(DamiActionType.SET_REGION, "YEONGJU", null, null, null, null, null, null, null, null, null);
        List<DamiAction> result = validator.validate(List.of(setYeongju, ids(DamiActionType.ADD_PLACES, "y1", "y2")),
                trip("HADONG", basketOf(30)), TODAY);
        assertThat(result).extracting(DamiAction::type)
                .containsExactly(DamiActionType.SET_REGION, DamiActionType.ADD_PLACES);
        assertThat(result.get(1).contentIds()).containsExactly("y1", "y2");
    }

    @Test
    void addPlaces_fullBasketWithRemove_freedRoomUsed() {
        stubContents(content("h", Region.HADONG, DataStatus.ACTIVE));
        List<DamiAction> result = validator.validate(
                List.of(ids(DamiActionType.REMOVE_PLACE, "b0"), ids(DamiActionType.ADD_PLACES, "h")),
                trip("HADONG", basketOf(30)), TODAY);
        assertThat(result).extracting(DamiAction::type)
                .containsExactly(DamiActionType.ADD_PLACES, DamiActionType.REMOVE_PLACE);
        assertThat(result.get(0).contentIds()).containsExactly("h");
    }

    @Test
    void addPlaces_roomAppliedAfterLookup_unknownDoesNotTakeLastSlot() {
        stubContents(content("valid", Region.HADONG, DataStatus.ACTIVE));
        List<DamiAction> result = validator.validate(List.of(ids(DamiActionType.ADD_PLACES, "unknown", "valid")),
                trip("HADONG", basketOf(29)), TODAY);
        assertThat(result.get(0).contentIds()).containsExactly("valid");
    }

    @Test
    void addPlaces_setRegionRevertedToCurrentRegion_fullBasketStillFull() {
        // 담는 곳이 지금 지역(하동)이면 지역 변경이 사라져 바구니가 그대로다. 자리가 없어 담기는 버리고,
        // 버려진 담기가 모델의 지역 변경을 바꿔 놓지 않는다.
        stubContents(content("h", Region.HADONG, DataStatus.ACTIVE));
        DamiAction setYeongju = new DamiAction(DamiActionType.SET_REGION, "YEONGJU", null, null, null, null, null, null, null, null, null);
        assertThat(validator.validate(List.of(setYeongju, ids(DamiActionType.ADD_PLACES, "h")),
                trip("HADONG", basketOf(30)), TODAY)).containsExactly(setYeongju);
    }

    @Test
    void addPlaces_uncardableContent_dropped() {
        stubContents(content("ok", Region.HADONG, DataStatus.ACTIVE), uncardable("nocard", Region.HADONG));
        List<DamiAction> result = validator.validate(List.of(ids(DamiActionType.ADD_PLACES, "nocard", "ok")),
                trip("HADONG"), TODAY);
        assertThat(result.get(0).contentIds()).containsExactly("ok");
    }

    private static DamiAction priority(Priority priority, String... ids) {
        return new DamiAction(DamiActionType.SET_PRIORITY, null, null, null, null, null, null, List.of(ids),
                priority, null, null);
    }

    private static DamiAction stay(Integer minutes, String... ids) {
        return new DamiAction(DamiActionType.SET_STAY_MINUTES, null, null, null, null, null, null, List.of(ids),
                null, minutes, null);
    }

    private static DamiAction depart(LocalTime time) {
        return new DamiAction(DamiActionType.SET_DEPART_TIME, null, null, null, null, null, null, null,
                null, null, time);
    }

    @Test
    void departTime_inRange_kept() {
        for (LocalTime t : List.of(LocalTime.of(10, 0), LocalTime.of(5, 0), LocalTime.of(18, 0))) {
            assertThat(validator.validate(List.of(depart(t)), trip(null), TODAY))
                    .extracting(DamiAction::type, DamiAction::departTime)
                    .containsExactly(org.assertj.core.groups.Tuple.tuple(DamiActionType.SET_DEPART_TIME, t));
        }
        for (LocalTime t : java.util.Arrays.asList(LocalTime.of(4, 59), LocalTime.of(18, 1), null)) {
            assertThat(validator.validate(List.of(depart(t)), trip(null), TODAY)).isEmpty();
        }
    }

    @Test
    void actions_departTimeSortedAfterTripDate() {
        List<DamiAction> in = List.of(depart(LocalTime.of(10, 0)), priority(Priority.OPTIONAL, "a"),
                tripDate(TODAY, 2));

        assertThat(validator.validate(in, trip("HADONG", "a"), TODAY)).extracting(DamiAction::type)
                .containsExactly(DamiActionType.SET_TRIP_DATE, DamiActionType.SET_DEPART_TIME,
                        DamiActionType.SET_PRIORITY);
    }

    @Test
    void priority_basketIds_kept() {
        List<DamiAction> result = validator.validate(List.of(priority(Priority.MUST_VISIT, "a", "b")),
                trip("HADONG", "a", "b", "c"), TODAY);

        assertThat(result).hasSize(1);
        assertThat(result.get(0).priority()).isEqualTo(Priority.MUST_VISIT);
        assertThat(result.get(0).contentIds()).containsExactly("a", "b");
    }

    @Test
    void priority_idNotInBasket_dropsWholeAction() {
        assertThat(validator.validate(List.of(priority(Priority.MUST_VISIT, "a", "x")), trip("HADONG", "a"), TODAY))
                .isEmpty();
    }

    @Test
    void priority_nullOrEmpty_dropped() {
        java.util.List<String> withNull = java.util.Arrays.asList("a", null);
        List<DamiAction> in = List.of(priority(null, "a"), priority(Priority.OPTIONAL),
                new DamiAction(DamiActionType.SET_PRIORITY, null, null, null, null, null, null, withNull,
                        Priority.OPTIONAL, null, null));

        assertThat(validator.validate(in, trip("HADONG", "a"), TODAY)).isEmpty();
    }

    @Test
    void stayMinutes_range() {
        for (Integer m : java.util.Arrays.asList(9, 481, null)) {
            assertThat(validator.validate(List.of(stay(m, "a")), trip("HADONG", "a"), TODAY)).isEmpty();
        }
        for (int m : new int[] {10, 480}) {
            assertThat(validator.validate(List.of(stay(m, "a")), trip("HADONG", "a"), TODAY))
                    .extracting(DamiAction::stayMinutes).containsExactly(m);
        }
    }

    @Test
    void itemEdits_onRemovedId_dropped() {
        List<DamiAction> result = validator.validate(
                List.of(ids(DamiActionType.REMOVE_PLACE, "a"), priority(Priority.OPTIONAL, "a", "b")),
                trip("HADONG", "a", "b"), TODAY);

        assertThat(result).extracting(DamiAction::type)
                .containsExactly(DamiActionType.REMOVE_PLACE, DamiActionType.SET_PRIORITY);
        assertThat(result.get(1).contentIds()).containsExactly("b");
    }

    @Test
    void itemEdits_withRegionChange_dropped() {
        DamiAction setYeongju = new DamiAction(DamiActionType.SET_REGION, "YEONGJU", null, null, null, null, null,
                null, null, null, null);

        assertThat(validator.validate(List.of(setYeongju, stay(120, "a")), trip("HADONG", "a"), TODAY))
                .extracting(DamiAction::type).containsExactly(DamiActionType.SET_REGION);
    }

    @Test
    void itemEdits_regionCancelledToCurrent_kept() {
        DamiAction setHadong = new DamiAction(DamiActionType.SET_REGION, "HADONG", null, null, null, null, null,
                null, null, null, null);

        assertThat(validator.validate(List.of(setHadong, priority(Priority.MUST_VISIT, "a")), trip("HADONG", "a"),
                TODAY)).extracting(DamiAction::type).containsExactly(DamiActionType.SET_PRIORITY);
    }

    @Test
    void itemEdits_sameIdTwice_lastWins_groupedByValue() {
        List<DamiAction> result = validator.validate(
                List.of(priority(Priority.MUST_VISIT, "a"), priority(Priority.MUST_VISIT, "b"),
                        priority(Priority.OPTIONAL, "a")),
                trip("HADONG", "a", "b"), TODAY);

        assertThat(result).extracting(DamiAction::priority, DamiAction::contentIds).containsExactly(
                org.assertj.core.groups.Tuple.tuple(Priority.MUST_VISIT, List.of("b")),
                org.assertj.core.groups.Tuple.tuple(Priority.OPTIONAL, List.of("a")));
    }

    @Test
    void itemEdits_foreignFieldsStripped() {
        DamiAction a = new DamiAction(DamiActionType.SET_PRIORITY, "HADONG", TODAY, 3, null, null, null,
                List.of("a"), Priority.OPTIONAL, 120, LocalTime.of(9, 0));

        assertThat(validator.validate(List.of(a), trip("HADONG", "a"), TODAY)).containsExactly(
                new DamiAction(DamiActionType.SET_PRIORITY, null, null, null, null, null, null, List.of("a"),
                        Priority.OPTIONAL, null, null));
    }

    @Test
    void departTime_serializedAsHourMinute() {
        String json = tools.jackson.databind.json.JsonMapper.builder().build().writeValueAsString(depart(LocalTime.of(10, 0)));

        assertThat(json).contains("\"departTime\":\"10:00\"");
    }
}
