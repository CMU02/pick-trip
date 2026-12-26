package travel_agency.pick_trip.domain.dami.dto.request;

import static org.assertj.core.api.Assertions.assertThat;

import jakarta.validation.ConstraintViolation;
import jakarta.validation.Validation;
import jakarta.validation.Validator;
import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.Test;
import travel_agency.pick_trip.domain.basket.entity.TravelCondition;
import travel_agency.pick_trip.domain.itinerary.scheduling.TravelMode;

/** 프롬프트에 그대로 들어가는 문자열은 길이를 막아 큰 요청이 모델 비용으로 번지지 않게 한다. */
class DamiMessageRequestValidationTest {

    private static final Validator VALIDATOR = Validation.buildDefaultValidatorFactory().getValidator();

    private static DamiMessageRequest request(String region, DamiBasketItem item, DamiHistoryPlace place) {
        var history = List.of(new DamiHistoryTurn("안녕", "네", List.of(place)));
        var trip = new DamiTrip(region, null, null, null, null, null, List.of(item));
        return new DamiMessageRequest("안녕", history, trip, LocalDate.of(2026, 12, 12));
    }

    private static List<String> violations(DamiMessageRequest request) {
        return VALIDATOR.validate(request).stream().map(ConstraintViolation::getPropertyPath).map(Object::toString)
                .toList();
    }

    @Test
    void normalRequest_valid() {
        assertThat(violations(request("HADONG", new DamiBasketItem("126", "화개장터", null, null),
                new DamiHistoryPlace("777", "쌍계사", "HADONG")))).isEmpty();
    }

    @Test
    void oversizedPromptStrings_rejected() {
        String long101 = "가".repeat(101);
        var res = violations(request("R".repeat(21), new DamiBasketItem("1".repeat(41), long101, null, null),
                new DamiHistoryPlace("2".repeat(41), long101, "R".repeat(21))));

        assertThat(res).containsExactlyInAnyOrder(
                "trip.region",
                "trip.basket[0].contentId", "trip.basket[0].title",
                "history[0].places[0].contentId", "history[0].places[0].title", "history[0].places[0].region");
    }

    @Test
    void oversizedStylesModesAndPriority_rejected() {
        var styles = java.util.Collections.nCopies(6, TravelCondition.LESS_WALKING);
        var modes = List.of(TravelMode.CAR, TravelMode.TRANSIT, TravelMode.CAR);
        var trip = new DamiTrip("HADONG", null, null, styles, modes, null,
                List.of(new DamiBasketItem("126", "화개장터", "P".repeat(21), null)));

        assertThat(violations(new DamiMessageRequest("안녕", List.of(), trip, LocalDate.of(2026, 12, 12))))
                .containsExactlyInAnyOrder("trip.styles", "trip.travelModes", "trip.basket[0].priority");
    }

    @Test
    void nullStyleOrModeElement_rejected() {
        var styles = new java.util.ArrayList<TravelCondition>();
        styles.add(null);
        var modes = new java.util.ArrayList<TravelMode>();
        modes.add(null);
        var trip = new DamiTrip("HADONG", null, null, styles, modes, null, null);

        assertThat(violations(new DamiMessageRequest("안녕", List.of(), trip, LocalDate.of(2026, 12, 12))))
                .hasSize(2)
                .anyMatch(p -> p.startsWith("trip.styles["))
                .anyMatch(p -> p.startsWith("trip.travelModes["));
    }

    @Test
    void companionNoteOver40_rejected_andOddMapViewAllowed() {
        var ok = new DamiTrip("HADONG", null, null, null, null, null, null, "가".repeat(40));
        var tooLong = new DamiTrip("HADONG", null, null, null, null, null, null, "가".repeat(41));
        var today = LocalDate.of(2026, 12, 12);
        var oddView = new DamiMapView(null, Double.NaN, 999.0, -999.0);

        assertThat(violations(new DamiMessageRequest("안녕", List.of(), ok, today, null, oddView))).isEmpty();
        assertThat(violations(new DamiMessageRequest("안녕", List.of(), tooLong, today)))
                .containsExactly("trip.companionNote");
    }
}
