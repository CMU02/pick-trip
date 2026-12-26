package travel_agency.pick_trip.domain.dami.service;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import travel_agency.pick_trip.domain.dami.dto.response.DamiActionType;
import travel_agency.pick_trip.domain.dami.dto.response.DamiStep;

class DamiStepResolverTest {

    /** 기본 입력에서 테스트마다 다른 값만 바꾸려는 빌더. */
    private static final class In {
        private String message = "안녕";
        private boolean hasRegion = true;
        private boolean hasDate = false;
        private Set<String> basketIds = Set.of("A", "B");
        private List<String> placeIds = List.of();
        private Set<DamiActionType> actionTypes = Set.of();
        private Set<String> chosenParts = Set.of();
        private boolean closedPending = false;
        private boolean keptNow = false;

        In message(String v) { message = v; return this; }
        In noRegion() { hasRegion = false; return this; }
        In withDate() { hasDate = true; return this; }
        In basket(String... v) { basketIds = Set.of(v); return this; }
        In places(String... v) { placeIds = List.of(v); return this; }
        In actions(DamiActionType... v) { actionTypes = Set.of(v); return this; }
        In datePicker() { chosenParts = Set.of("DatePicker"); return this; }
        In closedPending() { closedPending = true; return this; }
        In keptNow() { keptNow = true; return this; }

        DamiStepResolver.Input build() {
            return new DamiStepResolver.Input(message, hasRegion, hasDate, basketIds, placeIds, actionTypes,
                    chosenParts, closedPending, keptNow);
        }
    }

    private static void assertStep(In in, DamiStep expected) {
        // when
        DamiStep step = DamiStepResolver.resolve(in.build());

        // then
        assertThat(step).isEqualTo(expected);
    }

    @Test
    @DisplayName("지역이 없으면 추천이 있어도 지역 단계다.")
    void noRegion_region() {
        // given
        In in = new In().noRegion().places("C");

        // when, then
        assertStep(in, DamiStep.REGION);
    }

    @Test
    @DisplayName("바구니에 없는 추천이 있으면 장소 단계다.")
    void newRecommendations_places() {
        // given
        In in = new In().places("C");

        // when, then
        assertStep(in, DamiStep.PLACES);
    }

    @Test
    @DisplayName("새 추천이 있으면 날짜 선택기를 골라도 장소 단계다.")
    void recommendationsWithDatePicker_places() {
        // given
        In in = new In().places("C").datePicker();

        // when, then
        assertStep(in, DamiStep.PLACES);
    }

    @Test
    @DisplayName("한 곳만 담고 정하겠다고 하면 장소 단계에 머문다.")
    void onePick_places() {
        // given
        In in = new In().basket("A").message("담은 곳으로 정할게");

        // when, then
        assertStep(in, DamiStep.PLACES);
    }

    @Test
    @DisplayName("두 곳을 담아도 정하지 않으면 장소 단계에 머문다.")
    void twoPicksWithoutDeciding_staysOnPlaces() {
        // given
        In in = new In();

        // when, then
        assertStep(in, DamiStep.PLACES);
    }

    @Test
    @DisplayName("정하는 말을 하면 날짜 단계로 넘어간다.")
    void decidePhrase_date() {
        // given
        In in = new In().message("담은 곳으로 정할게");

        // when, then
        assertStep(in, DamiStep.DATE);
    }

    @Test
    @DisplayName("정하는 말은 새 추천보다 앞선다.")
    void decidePhrase_beatsNewRecommendations() {
        // given
        In in = new In().message("담은 곳으로 정할게").places("C");

        // when, then
        assertStep(in, DamiStep.DATE);
    }

    @Test
    @DisplayName("모델이 날짜 선택기를 고르면 날짜 단계다.")
    void modelDatePicker_date() {
        // given
        In in = new In().datePicker();

        // when, then
        assertStep(in, DamiStep.DATE);
    }

    @Test
    @DisplayName("날짜가 있고 정하는 말을 하면 일정 단계다.")
    void decideWithDate_plan() {
        // given
        In in = new In().withDate().message("이걸로 정할게").datePicker();

        // when, then
        assertStep(in, DamiStep.PLAN);
    }

    @Test
    @DisplayName("쉬는 곳이 남아 있으면 추천보다 휴무 단계가 앞선다.")
    void closed_beatsPlaces() {
        // given
        In in = new In().withDate().closedPending().places("C");

        // when, then
        assertStep(in, DamiStep.CLOSED);
    }

    @Test
    @DisplayName("날짜를 바꾸려 하면 휴무 단계보다 날짜 단계가 앞선다.")
    void dateChange_beatsClosed() {
        // given
        In in = new In().withDate().closedPending().datePicker();

        // when, then
        assertStep(in, DamiStep.DATE);
    }

    @Test
    @DisplayName("날짜를 바꾸겠다는 말은 추천이 있어도 날짜 단계다.")
    void dateChangePhrase_date() {
        // given
        In in = new In().withDate().closedPending().message("날짜를 바꿀래").places("C");

        // when, then
        assertStep(in, DamiStep.DATE);
    }

    @Test
    @DisplayName("그대로 두겠다는 말에는 모델이 날짜 선택기를 골라도 날짜 바꾸기로 보지 않는다.")
    void keepMessage_isNotDateChange() {
        // given
        In in = new In().withDate().datePicker().message("그대로 둘래");

        // when, then
        assertStep(in, DamiStep.PLAN);
        assertStep(in.closedPending(), DamiStep.CLOSED);
    }

    @Test
    @DisplayName("이미 담은 곳을 다시 보여 주면 일정 단계를 유지한다.")
    void swapShownAgain_plan() {
        // given
        In in = new In().withDate().places("B");

        // when, then
        assertStep(in, DamiStep.PLAN);
    }

    @Test
    @DisplayName("날짜가 있어도 새 추천이 있으면 장소 단계다.")
    void moreWithDate_places() {
        // given
        In in = new In().withDate().places("C");

        // when, then
        assertStep(in, DamiStep.PLACES);
    }

    @Test
    @DisplayName("이번에 그대로 두기로 했으면 새 추천이 있어도 일정 단계다.")
    void keptNow_beatsNewRecommendations() {
        // given
        In in = new In().withDate().keptNow().places("C");

        // when, then
        assertStep(in, DamiStep.PLAN);
    }

    @Test
    @DisplayName("이번 턴에 날짜를 받았으면 날짜 바꾸기로 보지 않는다.")
    void dateJustSet_isNotDateChange() {
        // given
        In in = new In().withDate().datePicker().actions(DamiActionType.SET_TRIP_DATE);

        // when
        boolean changing = DamiStepResolver.isDateChange(in.build());

        // then
        assertThat(changing).isFalse();
    }

    @ParameterizedTest
    @ValueSource(strings = {"담은 곳으로 정할게", "이걸로 정할게", "  이걸로 정할게.  ", "담은 곳으로 정할게 ."})
    @DisplayName("앞뒤 공백과 끝의 마침표는 빼고 정하는 말을 알아본다.")
    void isDecideMessage_ignoresSpacesAndPeriod(String message) {
        // when
        boolean decided = DamiStepResolver.isDecideMessage(message);

        // then
        assertThat(decided).isTrue();
    }

    @ParameterizedTest
    @ValueSource(strings = {"이걸로 정할게!", "음 이걸로 정할게", "날짜를 바꿀래"})
    @DisplayName("정해진 말과 다르면 정하는 말이 아니다.")
    void isDecideMessage_rejectsOthers(String message) {
        // when
        boolean decided = DamiStepResolver.isDecideMessage(message);

        // then
        assertThat(decided).isFalse();
    }
}
