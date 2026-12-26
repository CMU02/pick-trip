package travel_agency.pick_trip.domain.dami.service;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import travel_agency.pick_trip.domain.dami.dto.request.DamiBasketItem;
import travel_agency.pick_trip.domain.dami.dto.request.DamiTrip;
import travel_agency.pick_trip.domain.dami.dto.request.DamiTripDate;
import travel_agency.pick_trip.domain.dami.dto.response.DamiAction;
import travel_agency.pick_trip.domain.dami.dto.response.DamiActionType;
import travel_agency.pick_trip.domain.dami.dto.response.DamiMissing;

class DamiReadinessTest {

    private static DamiBasketItem item(String id) {
        return new DamiBasketItem(id, id, null, null);
    }

    private static DamiTrip trip(String region, DamiTripDate date, DamiBasketItem... items) {
        return new DamiTrip(region, date, null, null, null, null, List.of(items));
    }

    private static DamiAction action(DamiActionType type, String region, String... ids) {
        return new DamiAction(type, region, null, null, null, null, null, List.of(ids), null, null, null);
    }

    private static final DamiTripDate DATE = new DamiTripDate(LocalDate.of(2026, 12, 20), 1);

    @Test
    void emptyTrip_missingAll() {
        var r = DamiReadiness.compute(trip(null, null), List.of());

        assertThat(r.missing()).containsExactly(DamiMissing.REGION, DamiMissing.TRIP_DATE, DamiMissing.PLACES);
        assertThat(r.readyToPlan()).isFalse();
    }

    @Test
    void blankOrUnknownRegion_regionMissing() {
        assertThat(DamiReadiness.compute(trip(" ", DATE, item("a"), item("b")), List.of()).missing())
                .containsExactly(DamiMissing.REGION);
        assertThat(DamiReadiness.compute(trip("BUSAN", DATE, item("a"), item("b")), List.of()).missing())
                .containsExactly(DamiMissing.REGION);
        assertThat(DamiReadiness.compute(trip("hadong", DATE, item("a"), item("b")), List.of()).readyToPlan())
                .isTrue();
    }

    @Test
    void regionChangeClearsBasket_placesMissing() {
        var t = trip("HADONG", DATE, item("a"), item("b"), item("c"));

        var r = DamiReadiness.compute(t, List.of(action(DamiActionType.SET_REGION, "YEONGJU")));

        assertThat(r.missing()).containsExactly(DamiMissing.PLACES);
    }

    @Test
    void addPlacesReachesTwo_ready() {
        var t = trip("HADONG", DATE, item("a"));

        var r = DamiReadiness.compute(t, List.of(action(DamiActionType.ADD_PLACES, null, "a", "b")));

        assertThat(r.missing()).isEmpty();
        assertThat(r.readyToPlan()).isTrue();
    }

    @Test
    void removeBelowTwo_placesMissing() {
        var t = trip("HADONG", DATE, item("a"), item("b"));

        var r = DamiReadiness.compute(t, List.of(action(DamiActionType.REMOVE_PLACE, null, "b")));

        assertThat(r.missing()).containsExactly(DamiMissing.PLACES);
    }

    @Test
    void compute_itemEditsDoNotChangeMissing() {
        var t = trip("HADONG", DATE, item("a"), item("b"));
        var edits = List.of(
                new DamiAction(DamiActionType.SET_PRIORITY, null, null, null, null, null, null, List.of("a"),
                        travel_agency.pick_trip.domain.basket.entity.Priority.MUST_VISIT, null, null),
                new DamiAction(DamiActionType.SET_STAY_MINUTES, null, null, null, null, null, null, List.of("a"),
                        null, 120, null),
                new DamiAction(DamiActionType.SET_DEPART_TIME, null, null, null, null, null, null, null,
                        null, null, java.time.LocalTime.of(10, 0)));

        assertThat(DamiReadiness.compute(t, edits).missing()).isEmpty();
        assertThat(DamiReadiness.compute(t, edits).readyToPlan()).isTrue();
    }

    @Test
    @DisplayName("action을 적용한 바구니는 담긴 순서를 지킨다.")
    void basketAfter_keepsOrder() {
        // given
        var t = trip("HADONG", DATE, item("c"), item("a"), item("b"));
        var actions = List.of(action(DamiActionType.REMOVE_PLACE, null, "a"),
                action(DamiActionType.ADD_PLACES, null, "e", "d"));

        // when
        var basket = DamiReadiness.basketAfter(t, actions);

        // then
        assertThat(basket).containsExactly("c", "b", "e", "d");
    }

    @Test
    @DisplayName("지역이 바뀌면 이전 바구니를 비우고 새로 담은 곳만 남긴다.")
    void basketAfter_regionChangeClears() {
        // given
        var t = trip("HADONG", DATE, item("a"), item("b"));
        var actions = List.of(action(DamiActionType.SET_REGION, "YEONGJU"),
                action(DamiActionType.ADD_PLACES, null, "y"));

        // when
        var basket = DamiReadiness.basketAfter(t, actions);

        // then
        assertThat(basket).containsExactly("y");
    }
}
