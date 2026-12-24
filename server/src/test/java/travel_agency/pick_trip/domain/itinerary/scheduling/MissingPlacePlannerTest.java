package travel_agency.pick_trip.domain.itinerary.scheduling;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.tuple;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.CALLS_REAL_METHODS;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.times;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;

class MissingPlacePlannerTest {

    /** 2026-03-02 은 월요일이다. */
    private static final LocalDate MONDAY = LocalDate.of(2026, 3, 2);

    private static final SchedulingContext CAR = SchedulingContext.car(null);

    @Test
    @DisplayName("빠진 장소가 없으면 기존 계획과 똑같은 결과를 돌려준다.")
    void sameAsPlannerWhenNothingIsMissing() {
        // given
        Map<String, SchedulingPlace> places = places(place("a", 60), place("b", 60));
        List<List<String>> days = List.of(List.of("a"), List.of("b"));

        // when
        MissingPlacePlanner.Result result = plan(days, List.of(), List.of(), places, Map.of(), MONDAY, CAR);

        // then
        assertThat(result.planned()).isEqualTo(ItineraryPlanner.plan("여행", days, places, Map.of(), MONDAY, CAR));
        assertThat(result.readded()).isEmpty();
        assertThat(result.unplaced()).isEmpty();
    }

    @Test
    @DisplayName("빠진 장소를 다시 넣고 전달받은 이유를 붙인다.")
    void readdMissingPlace() {
        // given
        Map<String, SchedulingPlace> places = places(place("a", 60), place("b", 60));

        // when
        MissingPlacePlanner.Result result = plan(List.of(List.of("a")), List.of("b"), List.of(), places, Map.of("b", "다시 넣은 이유"), MONDAY, CAR);

        // then
        assertThat(contentIds(result)).containsExactly("a", "b");
        assertThat(result.planned().days().get(0).stops().get(1).reason()).isEqualTo("다시 넣은 이유");
        assertThat(result.readded()).containsExactly("b");
        assertThat(result.unplaced()).isEmpty();
    }

    @Test
    @DisplayName("AI 가 장소를 모두 빠뜨려도 빈 일차에 나눠 넣는다.")
    void readdEveryPlaceIntoEmptyDays() {
        // given
        Map<String, SchedulingPlace> places = places(place("a", 60), place("b", 60), place("c", 60));

        // when
        MissingPlacePlanner.Result result = plan(List.of(List.of(), List.of()), List.of("a", "b", "c"), List.of(), places, Map.of(), MONDAY, CAR);

        // then
        assertThat(contentIds(result)).containsExactlyInAnyOrder("a", "b", "c");
        assertThat(result.planned().days()).hasSize(2).allSatisfy(day -> assertThat(day.stops()).isNotEmpty());
    }

    @Test
    @DisplayName("좌표가 있는 일정에 좌표 없는 장소도 다시 넣는다.")
    void readdPlaceWithoutCoordinates() {
        // given
        SchedulingPlace located = new SchedulingPlace(
                "a", "a", null, 35.0, 127.0, OperatingHours.unknown(), 60, false);
        Map<String, SchedulingPlace> places = places(located, place("b", 60));

        // when
        MissingPlacePlanner.Result result = plan(List.of(List.of("a")), List.of("b"), List.of(), places, Map.of(), MONDAY, CAR);

        // then
        assertThat(contentIds(result)).containsExactlyInAnyOrder("a", "b");
    }

    @Test
    @DisplayName("여행 기간 내내 휴무인 장소는 넣지 않고 CLOSED 로 알린다.")
    void leaveOutPlaceClosedOnEveryDay() {
        // given
        Map<String, SchedulingPlace> places = places(
                place("a", 60), closedOn("m", false, DayOfWeek.MONDAY, DayOfWeek.TUESDAY));

        // when
        MissingPlacePlanner.Result result = plan(List.of(List.of("a"), List.of()), List.of("m"), List.of(), places, Map.of(), MONDAY, CAR);

        // then
        assertThat(contentIds(result)).containsExactly("a");
        assertThat(result.unplaced())
                .extracting(item -> item.place().contentId(), UnplacedPlace::reason, UnplacedPlace::message)
                .containsExactly(tuple("m", UnplacedReason.CLOSED, "여행 기간 동안 모두 휴무예요."));
    }

    @Test
    @DisplayName("하루라도 여는 장소는 여는 날에 넣는다.")
    void readdPlaceOpenOnSomeDay() {
        // given
        Map<String, SchedulingPlace> places = places(place("a", 60), closedOn("m", false, DayOfWeek.TUESDAY));

        // when
        MissingPlacePlanner.Result result = plan(List.of(List.of("a"), List.of()), List.of("m"), List.of(), places, Map.of(), MONDAY, CAR);

        // then
        assertThat(result.planned().days().get(0).stops())
                .extracting(ScheduledStop::contentId).containsExactly("a", "m");
        assertThat(result.unplaced()).isEmpty();
    }

    @Test
    @DisplayName("여행 날짜가 없으면 휴무를 알 수 없으므로 넣는다.")
    void readdClosedPlaceWithoutTravelDate() {
        // given
        Map<String, SchedulingPlace> places = places(place("a", 60), closedOn("m", false, DayOfWeek.values()));

        // when
        MissingPlacePlanner.Result result = plan(List.of(List.of("a")), List.of("m"), List.of(), places, Map.of(), null, CAR);

        // then
        assertThat(contentIds(result)).containsExactly("a", "m");
        assertThat(result.unplaced()).isEmpty();
    }

    @Test
    @DisplayName("꼭 가기 장소는 내내 휴무여도 넣고 휴무 안내를 남긴다.")
    void keepClosedMustVisitPlace() {
        // given
        Map<String, SchedulingPlace> places = places(place("a", 60), closedOn("m", true, DayOfWeek.MONDAY));

        // when
        MissingPlacePlanner.Result result = plan(List.of(List.of("a")), List.of("m"), List.of(), places, Map.of(), MONDAY, CAR);

        // then
        assertThat(contentIds(result)).containsExactly("a", "m");
        assertThat(result.planned().days().get(0).stops().get(1).notes()).contains("방문 예정일이 휴무일입니다.");
        assertThat(result.unplaced()).isEmpty();
    }

    @Test
    @DisplayName("시작 장소는 우선순위가 낮고 하루가 늦어져도 넣고 첫 자리에 둔다.")
    void keepStartPlace() {
        // given
        Map<String, SchedulingPlace> places = places(place("a", 600), place("s", 300));

        // when
        MissingPlacePlanner.Result result = plan(List.of(List.of("a")), List.of("s"), List.of(), places, Map.of(), MONDAY, SchedulingContext.car("s"));

        // then
        assertThat(contentIds(result)).containsExactly("s", "a");
        assertThat(result.unplaced()).isEmpty();
    }

    @Test
    @DisplayName("시작 장소를 먼저 넣은 일정을 기준으로 나머지 장소를 판단한다.")
    void placeStartBeforeTryingOthers() {
        // given: p 와 s 중 하나만 하루에 들어간다. p 를 먼저 넣고 s 를 강제로 더하면 밤 9시를 넘긴다.
        Map<String, SchedulingPlace> places = places(place("a", 300), place("p", 300), place("s", 300));

        // when
        MissingPlacePlanner.Result result = plan(List.of(List.of("a")), List.of("p", "s"), List.of(), places, Map.of(), MONDAY, SchedulingContext.car("s"));

        // then
        assertThat(contentIds(result)).containsExactly("s", "a");
        assertThat(result.unplaced()).extracting(item -> item.place().contentId()).containsExactly("p");
    }

    @Test
    @DisplayName("넣어도 운영시간을 넘기는 장소는 넣지 않고 실제 운영시간과 함께 알린다.")
    void leaveOutPlaceThatRunsPastClosing() {
        // given: a 를 먼저 가든 나중에 가든 m 의 90분 관람이 10시를 넘긴다.
        Map<String, SchedulingPlace> places = places(place("a", 60), withHours("m", 9 * 60, 10 * 60, 90));

        // when
        MissingPlacePlanner.Result result = plan(List.of(List.of("a")), List.of("m"), List.of(), places, Map.of(), MONDAY, CAR);

        // then
        assertThat(contentIds(result)).containsExactly("a");
        assertThat(result.unplaced())
                .extracting(UnplacedPlace::reason, UnplacedPlace::message)
                .containsExactly(tuple(
                        UnplacedReason.OUT_OF_HOURS, "운영시간(09:00~10:00) 안에 들를 수 있는 시간이 없어요."));
    }

    @Test
    @DisplayName("개장 시각을 모르면 안내 문장에서 운영시간을 뺀다.")
    void omitHoursFromMessageWhenOpenTimeIsUnknown() {
        // given
        UnplacedPlace unplaced = new UnplacedPlace(
                withHours("m", null, 17 * 60, 60), UnplacedReason.OUT_OF_HOURS);

        // when & then
        assertThat(unplaced.message()).isEqualTo("운영시간 안에 들를 수 있는 시간이 없어요.");
    }

    @Test
    @DisplayName("넣으면 하루가 밤 9시를 넘기는 장소는 넣지 않고, 정확히 9시에 끝나면 넣는다.")
    void leaveOutPlaceThatPushesDayPastSoftEnd() {
        // given: 09:00 시작, a 600분 + 이동 20분이면 19:20 이다. 100분이면 21:00, 101분이면 21:01 에 끝난다.
        Map<String, SchedulingPlace> places = places(place("a", 600), place("fit", 100), place("over", 101));

        // when
        MissingPlacePlanner.Result fits = plan(List.of(List.of("a")), List.of("fit"), List.of(), places, Map.of(), MONDAY, CAR);
        MissingPlacePlanner.Result tooLong = plan(List.of(List.of("a")), List.of("over"), List.of(), places, Map.of(), MONDAY, CAR);

        // then
        assertThat(contentIds(fits)).containsExactly("a", "fit");
        assertThat(contentIds(tooLong)).containsExactly("a");
        assertThat(tooLong.unplaced())
                .extracting(UnplacedPlace::reason, UnplacedPlace::message)
                .containsExactly(tuple(UnplacedReason.NO_TIME, "넣으면 하루 일정이 밤 9시를 넘어요."));
    }

    @Test
    @DisplayName("일차별 시작 시각을 늦추면 그 시각을 기준으로 시간이 되는지 판단한다.")
    void respectDayStartTimes() {
        // given: 09:00 에 시작하면 들어가지만 18:00 에 시작하면 밤 9시를 넘긴다.
        Map<String, SchedulingPlace> places = places(place("a", 90), place("b", 90));
        SchedulingContext lateStart = new SchedulingContext(
                TravelMode.CAR, null, null, null, List.of(LocalTime.of(18, 0)));

        // when
        MissingPlacePlanner.Result result = plan(List.of(List.of("a")), List.of("b"), List.of(), places, Map.of(), MONDAY, lateStart);

        // then
        assertThat(result.unplaced()).extracting(UnplacedPlace::reason).containsExactly(UnplacedReason.NO_TIME);
    }

    @Test
    @DisplayName("이미 자정까지 잘린 하루라도 더 길어지면 넣지 않는다.")
    void leaveOutPlaceWhenDayIsAlreadyClampedAtMidnight() {
        // given: 두 곳만으로 자정을 넘겨, 표시 시각은 장소를 더 넣어도 23:59 로 같다.
        Map<String, SchedulingPlace> places = places(place("a", 600), place("b", 600), place("c", 30));

        // when
        MissingPlacePlanner.Result result = plan(List.of(List.of("a", "b")), List.of("c"), List.of(), places, Map.of(), MONDAY, CAR);

        // then
        assertThat(contentIds(result)).containsExactly("a", "b");
        assertThat(result.unplaced()).extracting(UnplacedPlace::reason).containsExactly(UnplacedReason.NO_TIME);
    }

    @Test
    @DisplayName("이유가 겹치면 휴무, 운영시간, 시간 부족 순으로 하나만 알린다.")
    void reportFirstMatchingReason() {
        // given: closed 는 휴무이면서 운영시간도 지나고, late 는 운영시간을 넘기면서 하루도 늦어진다.
        SchedulingPlace closed = new SchedulingPlace("closed", "closed", null, null, null,
                new OperatingHours(540, 600, Set.of(DayOfWeek.MONDAY), Set.of(), Set.of(), Set.of(), true), 300, false);
        Map<String, SchedulingPlace> places = places(place("a", 600), closed, withHours("late", 540, 600, 300));

        // when
        MissingPlacePlanner.Result result = plan(List.of(List.of("a")), List.of("closed", "late"), List.of(), places, Map.of(), MONDAY, CAR);

        // then
        assertThat(result.unplaced()).extracting(UnplacedPlace::reason)
                .containsExactly(UnplacedReason.CLOSED, UnplacedReason.OUT_OF_HOURS);
    }

    @Test
    @DisplayName("앞에서 넣은 장소까지 포함한 일정을 기준으로 다음 장소를 판단한다.")
    void tryNextPlaceAgainstAcceptedOnes() {
        // given: 하나는 들어가지만 둘 다 넣으면 밤 9시를 넘긴다. 뒤의 짧은 장소는 다시 들어간다.
        Map<String, SchedulingPlace> places = places(
                place("a", 300), place("first", 300), place("second", 300), place("short", 30));

        // when
        MissingPlacePlanner.Result result = plan(List.of(List.of("a")),
                List.of("first", "second", "short"), List.of(), places, Map.of(), MONDAY, CAR);

        // then
        assertThat(result.readded()).containsExactly("first", "short");
        assertThat(result.unplaced()).extracting(item -> item.place().contentId()).containsExactly("second");
        assertThat(contentIds(result)).containsExactlyInAnyOrder("a", "first", "short");
    }

    @Test
    @DisplayName("넣으면 다른 장소가 운영시간을 넘기게 되는 장소는 넣지 않고 CONFLICT 로 알린다.")
    void leaveOutPlaceThatPushesAnotherPastClosing() {
        // given: m 을 먼저 들르는 순서가 이동이 짧아, 넣으면 m 은 제때 끝나고 a 가 폐장 시각을 넘긴다.
        Map<String, SchedulingPlace> places = places(
                at("m", 35.0, 630, 90, false), at("a", 35.1, 630, 90, false), at("c", 35.2, null, 90, false));

        // when
        MissingPlacePlanner.Result result = plan(List.of(List.of("a", "c")),
                List.of("m"), List.of(), places, Map.of(), MONDAY, CAR);

        // then
        assertThat(contentIds(result)).containsExactly("a", "c");
        assertThat(result.unplaced())
                .extracting(UnplacedPlace::reason, UnplacedPlace::message)
                .containsExactly(tuple(
                        UnplacedReason.CONFLICT, "넣으면 다른 장소가 운영시간을 넘겨요."));
    }

    @Test
    @DisplayName("이미 운영시간을 넘긴 다른 장소가 더 늦어지는 자리밖에 없으면 CONFLICT 로 알린다.")
    void leaveOutPlaceThatMakesLatePlaceLater() {
        // given: a 는 혼자여도 30분을 넘긴다. m 은 맨 앞에서만 제때 끝나는데 그러면 a 가 더 밀린다.
        Map<String, SchedulingPlace> places = places(
                at("m", 35.0, 690, 60, false), at("a", 35.1, 600, 90, false), at("c", 35.2, null, 90, false));

        // when
        MissingPlacePlanner.Result result = plan(
                List.of(List.of("a", "c")), List.of("m"), List.of(), places, Map.of(), MONDAY, CAR);

        // then
        assertThat(result.unplaced()).extracting(UnplacedPlace::reason).containsExactly(UnplacedReason.CONFLICT);
    }

    @Test
    @DisplayName("밤 9시만 넘기는 자리가 하나라도 있으면 다른 자리의 이유와 상관없이 NO_TIME 으로 알린다.")
    void reportNoTimeWhenSomeSlotOnlyRunsLate() {
        // given: m 을 맨 앞에 넣으면 a 가 폐장 시각을 넘기고, 맨 뒤에 넣으면 밤 9시만 넘긴다.
        Map<String, SchedulingPlace> places = places(
                at("m", 35.0, null, 700, false), at("a", 35.1, 630, 90, false), at("c", 35.2, null, 90, false));

        // when
        MissingPlacePlanner.Result result = plan(
                List.of(List.of("a", "c")), List.of("m"), List.of(), places, Map.of(), MONDAY, CAR);

        // then
        assertThat(result.unplaced()).extracting(UnplacedPlace::reason).containsExactly(UnplacedReason.NO_TIME);
    }

    @Test
    @DisplayName("어느 자리에 넣어도 자기 관람이 운영시간을 넘기면 OUT_OF_HOURS 로 알린다.")
    void reportOwnHoursBeforeConflict() {
        // given
        Map<String, SchedulingPlace> places = places(
                at("m", 35.0, 600, 90, false), at("a", 35.1, 600, 90, false), at("c", 35.2, null, 90, false));

        // when
        MissingPlacePlanner.Result result = plan(List.of(List.of("a", "c")),
                List.of("m"), List.of(), places, Map.of(), MONDAY, CAR);

        // then
        assertThat(result.unplaced()).extracting(UnplacedPlace::reason).containsExactly(UnplacedReason.OUT_OF_HOURS);
    }

    @Test
    @DisplayName("이미 운영시간을 넘긴 다른 장소가 그대로면 넣는다.")
    void readdPlaceWhenLatePlaceStaysTheSame() {
        // given: a 는 늘 30분을 넘긴다. 좌표가 없어 b 는 a 뒤에 붙고 a 의 시각은 바뀌지 않는다.
        Map<String, SchedulingPlace> places = places(withHours("a", 540, 600, 90), place("b", 60));

        // when
        MissingPlacePlanner.Result result = plan(List.of(List.of("a")), List.of("b"), List.of(), places, Map.of(), MONDAY, CAR);

        // then
        assertThat(contentIds(result)).containsExactly("a", "b");
        assertThat(result.unplaced()).isEmpty();
    }

    @Test
    @DisplayName("꼭 가기 장소는 다른 장소가 운영시간을 넘기게 되어도 넣는다.")
    void keepMustVisitPlaceDespiteConflict() {
        // given
        Map<String, SchedulingPlace> places = places(
                at("m", 35.0, 630, 90, true), at("a", 35.1, 630, 90, false), at("c", 35.2, null, 90, false));

        // when
        MissingPlacePlanner.Result result = plan(List.of(List.of("a", "c")),
                List.of("m"), List.of(), places, Map.of(), MONDAY, CAR);

        // then
        assertThat(contentIds(result)).containsExactlyInAnyOrder("a", "c", "m");
        assertThat(result.unplaced()).isEmpty();
    }

    @Test
    @DisplayName("AI 추가 장소와 빠진 장소가 함께 들어가지 않으면 빠진 장소를 넣고 추가 장소는 조용히 뺀다.")
    void preferMissingPlaceOverExtra() {
        // given: 300분짜리는 하루에 둘까지만 들어간다. 30분짜리 추가 장소는 남은 시간에 들어간다.
        Map<String, SchedulingPlace> places = places(
                place("a", 300), place("extra", 300), place("small", 30), place("b", 300));

        // when
        MissingPlacePlanner.Result result = plan(List.of(List.of("extra", "a", "small")), List.of("b"), List.of("extra", "small"),
                places, Map.of(), MONDAY, CAR);

        // then
        assertThat(contentIds(result)).containsExactlyInAnyOrder("a", "b", "small");
        assertThat(result.readded()).containsExactly("b");
        assertThat(result.unplaced()).isEmpty();
        assertThat(result.droppedExtras()).containsExactly("extra");
    }

    @Test
    @DisplayName("AI 추가 장소는 AI 가 준 순서대로 넣어 보고, 내내 휴무면 뺀다.")
    void tryExtrasInAiOrder() {
        // given: x1 과 x2 중 하나만 들어간다.
        Map<String, SchedulingPlace> places = places(place("a", 60), place("b", 60),
                closedOn("closed", false, DayOfWeek.MONDAY), place("x1", 400), place("x2", 300));

        // when
        MissingPlacePlanner.Result result = plan(List.of(List.of("closed", "x1", "a", "x2")), List.of("b"), List.of("closed", "x1", "x2"),
                places, Map.of(), MONDAY, CAR);

        // then
        assertThat(contentIds(result)).containsExactlyInAnyOrder("a", "b", "x1");
        assertThat(result.droppedExtras()).containsExactly("closed", "x2");
    }

    @Test
    @DisplayName("빠진 장소가 없으면 AI 추가 장소가 하루를 넘겨도 기존 계획 그대로 둔다.")
    void keepExtrasWhenNothingIsMissing() {
        // given
        Map<String, SchedulingPlace> places = places(place("a", 600), place("extra", 600));
        List<List<String>> days = List.of(List.of("extra", "a"));

        // when
        MissingPlacePlanner.Result result = plan(days, List.of(), List.of("extra"), places, Map.of(), MONDAY, CAR);

        // then
        assertThat(result.planned()).isEqualTo(ItineraryPlanner.plan("여행", days, places, Map.of(), MONDAY, CAR));
        assertThat(result.droppedExtras()).isEmpty();
    }

    @Test
    @DisplayName("모두 넣고 다시 세운 일정이 나빠지지 않으면 그 일정을 그대로 쓴다.")
    void useFullPlanWhenItIsNoWorse() {
        // given
        Map<String, SchedulingPlace> places = places(at("a", 35.0, null, 90, false), at("b", 35.3, null, 90, false),
                at("c", 35.1, null, 90, false), at("x", 35.2, null, 90, false));

        // when
        MissingPlacePlanner.Result result = plan(List.of(List.of("a", "x"), List.of("b")),
                List.of("c"), List.of("x"), places, Map.of(), MONDAY, CAR);

        // then
        assertThat(result.planned()).isEqualTo(ItineraryPlanner.plan("여행",
                List.of(List.of("a"), List.of("b", "c", "x")), places, Map.of(), MONDAY, CAR));
        assertThat(result.readded()).containsExactly("c");
    }

    @Test
    @DisplayName("전체를 다시 세우면 운영시간이 어긋나도, 비어 있는 날에 들어가는 장소는 넣는다.")
    void readdPlaceThatFitsEmptyDay() {
        // given: p1 은 화요일에 쉬어 둘 다 월요일에 가고 화요일이 빈다.
        Map<String, SchedulingPlace> places = places(
                open9to17("p2", 35.05, 180), open9to17("p1", 35.25, 180, DayOfWeek.TUESDAY),
                open9to17("p0", 35.2, 120));

        // when
        MissingPlacePlanner.Result result = plan(List.of(List.of("p2"), List.of("p1")),
                List.of("p0"), List.of(), places, Map.of(), MONDAY, CAR);

        // then
        assertThat(result.unplaced()).isEmpty();
        assertThat(contentIds(result)).containsExactlyInAnyOrder("p0", "p1", "p2");
        assertThat(result.planned().days()).allSatisfy(day -> assertThat(day.stops()).isNotEmpty());
    }

    @Test
    @DisplayName("장소를 넣느라 차 있던 날을 비우지 않는다.")
    void doNotEmptyDayWhenReadding() {
        // given: 전체를 다시 세우면 화요일에 쉬는 m 이 월요일로 옮겨 가며 화요일이 빈다.
        Map<String, SchedulingPlace> places = places(
                new SchedulingPlace("a", "a", null, 35.0, 127.0, hours(600, null), 90, false),
                new SchedulingPlace("b", "b", null, 35.05, 127.0, hours(600, null), 90, false),
                new SchedulingPlace("m", "m", null, 35.1, 127.0, hours(600, 1020, DayOfWeek.TUESDAY), 180, false));

        // when
        MissingPlacePlanner.Result result = plan(List.of(List.of("a"), List.of("b")),
                List.of("m"), List.of(), places, Map.of(), MONDAY, CAR);

        // then
        assertThat(result.unplaced()).isEmpty();
        assertThat(result.planned().days()).allSatisfy(day -> assertThat(day.stops()).isNotEmpty());
        assertThat(result.planned().days().get(0).stops()).extracting(ScheduledStop::contentId).contains("m");
    }

    @Test
    @DisplayName("이미 밤 9시를 넘긴 날이 있어도 다른 날에 들어가면 넣는다.")
    void readdIntoAnotherDayWhenOneDayIsAlreadyLate() {
        // given
        Map<String, SchedulingPlace> places = places(place("a", 800), place("b", 60), place("c", 60));

        // when
        MissingPlacePlanner.Result result = plan(List.of(List.of("a"), List.of("b")),
                List.of("c"), List.of(), places, Map.of(), MONDAY, CAR);

        // then
        assertThat(dayContentIds(result)).containsExactly(List.of("a"), List.of("c", "b"));
        assertThat(result.unplaced()).isEmpty();
    }

    @Test
    @DisplayName("하나씩 넣을 때도 쉬는 날을 피해 여는 날에 넣는다.")
    void insertOnOpenDayOnly() {
        // given: 전체를 다시 세우면 a 와 b 가 한 날에 몰려 밤 9시를 넘긴다. m 은 두 날 모두 시간이 되지만 월요일에 쉰다.
        Map<String, SchedulingPlace> places = places(
                place("a", 600), place("b", 600), closedOn("m", false, DayOfWeek.MONDAY));

        // when
        MissingPlacePlanner.Result result = plan(List.of(List.of("a"), List.of("b")),
                List.of("m"), List.of(), places, Map.of(), MONDAY, CAR);

        // then
        assertThat(dayContentIds(result)).containsExactly(List.of("a"), List.of("m", "b"));
        assertThat(result.unplaced()).isEmpty();
    }

    @Test
    @DisplayName("하나씩 넣을 때는 빈 날을 먼저 채운다.")
    void fillEmptyDayFirst() {
        // given: AI 가 3일 여행에 이틀만 줬다. a 때문에 전체를 다시 세운 일정은 쓸 수 없다.
        Map<String, SchedulingPlace> places = places(place("a", 800), place("b", 60), place("c", 60), place("d", 60));

        // when
        MissingPlacePlanner.Result result = MissingPlacePlanner.plan("여행", List.of(List.of("a"), List.of("b")), 3,
                List.of("c", "d"), List.of(), places, Map.of(), MONDAY, CAR);

        // then
        assertThat(dayContentIds(result)).containsExactly(List.of("a"), List.of("d", "b"), List.of("c"));
    }

    @Test
    @DisplayName("하나씩 넣을 때는 이동이 가장 적게 늘어나는 자리에 넣는다.")
    void insertWhereTravelGrowsLeast() {
        // given: big 이 들어가지 않아 하나씩 넣는다. m 은 a 와 b 사이라 이동이 늘지 않는다.
        Map<String, SchedulingPlace> places = places(at("a", 35.0, null, 60, false), at("b", 35.2, null, 60, false),
                at("m", 35.1, null, 60, false), at("big", 35.3, null, 900, false));

        // when
        MissingPlacePlanner.Result result = plan(List.of(List.of("a", "b")),
                List.of("m", "big"), List.of(), places, Map.of(), MONDAY, CAR);

        // then
        assertThat(contentIds(result)).containsExactly("a", "m", "b");
        assertThat(result.unplaced()).extracting(item -> item.place().contentId(), UnplacedPlace::reason)
                .containsExactly(tuple("big", UnplacedReason.NO_TIME));
    }

    @Test
    @DisplayName("하나씩 넣을 때도 시작 장소 앞에는 넣지 않는다.")
    void keepStartFirstWhenInserting() {
        // given: m 은 s 앞에 두는 것이 이동이 가장 적다.
        Map<String, SchedulingPlace> places = places(at("s", 35.1, null, 60, false), at("a", 35.2, null, 60, false),
                at("m", 35.0, null, 60, false), at("big", 35.3, null, 900, false));

        // when
        MissingPlacePlanner.Result result = plan(List.of(List.of("s", "a")),
                List.of("m", "big"), List.of(), places, Map.of(), MONDAY, SchedulingContext.car("s"));

        // then
        assertThat(contentIds(result)).containsExactly("s", "m", "a");
    }

    @Test
    @DisplayName("하나씩 넣으며 하루를 다시 계산해도 휴무 안내를 잃지 않는다.")
    void keepClosedNoteWhenInserting() {
        // given
        Map<String, SchedulingPlace> places = places(closedOn("closed", true, DayOfWeek.MONDAY), place("a", 60),
                place("m", 60), place("big", 900));

        // when
        MissingPlacePlanner.Result result = plan(List.of(List.of("closed", "a")),
                List.of("m", "big"), List.of(), places, Map.of("m", "이유"), MONDAY, CAR);

        // then
        assertThat(result.planned().days().get(0).stops())
                .filteredOn(stop -> stop.contentId().equals("closed")).singleElement()
                .satisfies(stop -> assertThat(stop.notes()).contains("방문 예정일이 휴무일입니다."));
        assertThat(result.planned().days().get(0).stops())
                .filteredOn(stop -> stop.contentId().equals("m")).singleElement()
                .satisfies(stop -> assertThat(stop.reason()).isEqualTo("이유"));
    }

    @Test
    @DisplayName("AI 가 일차를 적게 줬고 넣을 장소도 없으면 빈 일차를 늘리지 않는다.")
    void doNotAddEmptyDays() {
        // given
        Map<String, SchedulingPlace> places = places(
                place("a", 60), place("b", 60), closedOn("m", false, DayOfWeek.values()));

        // when
        MissingPlacePlanner.Result result = MissingPlacePlanner.plan("여행", List.of(List.of("a"), List.of("b")), 3,
                List.of("m"), List.of(), places, Map.of(), MONDAY, CAR);

        // then
        assertThat(dayContentIds(result)).containsExactly(List.of("a"), List.of("b"));
        assertThat(result.unplaced()).extracting(UnplacedPlace::reason).containsExactly(UnplacedReason.CLOSED);
    }

    @Test
    @DisplayName("갈 수 있는 날이 그날뿐이면 앞에 빈 날이 남아도 넣는다.")
    void leaveGapOnlyWhenThereIsNoOtherSlot() {
        // given: m 은 월요일에 시간이 없고 화요일에 쉬어 수요일만 남는다.
        SchedulingPlace m = new SchedulingPlace(
                "m", "m", null, null, null, hours(null, null, DayOfWeek.TUESDAY), 300, false);
        Map<String, SchedulingPlace> places = places(place("a", 700), m);

        // when
        MissingPlacePlanner.Result result = MissingPlacePlanner.plan("여행", List.of(List.of("a")), 3,
                List.of("m"), List.of(), places, Map.of(), MONDAY, CAR);

        // then
        assertThat(dayContentIds(result)).containsExactly(List.of("a"), List.of(), List.of("m"));
    }

    @Test
    @DisplayName("장소가 몇 곳이든 계획은 두 번까지만 세우고, 판단할 장소가 없으면 한 번만 세운다.")
    void planAtMostTwice() {
        // given
        Map<String, SchedulingPlace> places = places(place("a", 60), closedOn("closed", false, DayOfWeek.MONDAY),
                closedOn("must", true, DayOfWeek.MONDAY), place("b", 60), place("c", 900), place("extra", 60));

        try (MockedStatic<ItineraryPlanner> planner = mockStatic(ItineraryPlanner.class, CALLS_REAL_METHODS)) {
            // when & then
            plan(List.of(List.of("a", "extra")), List.of("must", "closed", "b", "c"),
                    List.of("extra"), places, Map.of(), MONDAY, CAR);
            planner.verify(() -> ItineraryPlanner.plan(any(), any(), any(), any(), any(), any()), times(2));

            planner.clearInvocations();
            plan(List.of(List.of("a")), List.of("must", "closed"), List.of(), places, Map.of(), MONDAY, CAR);
            planner.verify(() -> ItineraryPlanner.plan(any(), any(), any(), any(), any(), any()), times(1));
        }
    }

    /** AI 가 여행 기간만큼 일차를 준 경우. */
    private static MissingPlacePlanner.Result plan(List<List<String>> days, List<String> missing,
                                                   List<String> extras, Map<String, SchedulingPlace> places,
                                                   Map<String, String> reasons, LocalDate travelDate,
                                                   SchedulingContext context) {
        return MissingPlacePlanner.plan(
                "여행", days, days.size(), missing, extras, places, reasons, travelDate, context);
    }

    private static List<List<String>> dayContentIds(MissingPlacePlanner.Result result) {
        return result.planned().days().stream()
                .map(day -> day.stops().stream().map(ScheduledStop::contentId).toList())
                .toList();
    }

    private static SchedulingPlace open9to17(String contentId, double latitude, int stayMinutes,
                                             DayOfWeek... closedDays) {
        return new SchedulingPlace(contentId, contentId, null, latitude, 127.0,
                hours(540, 1020, closedDays), stayMinutes, false);
    }

    private static OperatingHours hours(Integer open, Integer close, DayOfWeek... closedDays) {
        return new OperatingHours(open, close, Set.of(closedDays), Set.of(), Set.of(), Set.of(), true);
    }

    private static List<String> contentIds(MissingPlacePlanner.Result result) {
        return result.planned().days().stream()
                .flatMap(day -> day.stops().stream())
                .map(ScheduledStop::contentId)
                .toList();
    }

    private static Map<String, SchedulingPlace> places(SchedulingPlace... places) {
        Map<String, SchedulingPlace> byId = new LinkedHashMap<>();
        for (SchedulingPlace place : places) {
            byId.put(place.contentId(), place);
        }
        return byId;
    }

    /** 좌표가 없어 장소 사이 이동은 언제나 20분이다. */
    private static SchedulingPlace place(String contentId, int stayMinutes) {
        return new SchedulingPlace(
                contentId, contentId, null, null, null, OperatingHours.unknown(), stayMinutes, false);
    }

    /** 위도 0.1도 차이는 자동차로 25분이다. */
    private static SchedulingPlace at(String contentId, double latitude, Integer close, int stayMinutes,
                                      boolean mustVisit) {
        return new SchedulingPlace(contentId, contentId, null, latitude, 127.0,
                new OperatingHours(null, close, Set.of(), Set.of(), Set.of(), Set.of(), true), stayMinutes, mustVisit);
    }

    private static SchedulingPlace closedOn(String contentId, boolean mustVisit, DayOfWeek... closedDays) {
        return new SchedulingPlace(contentId, contentId, null, null, null,
                new OperatingHours(null, null, Set.of(closedDays), Set.of(), Set.of(), Set.of(), true), 60, mustVisit);
    }

    private static SchedulingPlace withHours(String contentId, Integer open, Integer close, int stayMinutes) {
        return new SchedulingPlace(contentId, contentId, null, null, null,
                new OperatingHours(open, close, Set.of(), Set.of(), Set.of(), Set.of(), true), stayMinutes, false);
    }
}
