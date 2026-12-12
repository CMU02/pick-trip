package travel_agency.pick_trip.domain.dami.service;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDate;
import java.util.List;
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
        return new DamiAction(type, region, null, null, null, null, null, List.of(ids));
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
}
