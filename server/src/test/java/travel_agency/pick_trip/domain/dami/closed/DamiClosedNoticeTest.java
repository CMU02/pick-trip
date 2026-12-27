package travel_agency.pick_trip.domain.dami.closed;

import static org.assertj.core.api.Assertions.assertThat;
import static travel_agency.pick_trip.domain.dami.closed.DamiClosedNotice.KEEP_TEXT;
import static travel_agency.pick_trip.domain.dami.closed.DamiClosedNotice.kept;
import static travel_agency.pick_trip.domain.dami.closed.DamiClosedNotice.partlyClosed;
import static travel_agency.pick_trip.domain.dami.closed.DamiClosedNotice.partlyTold;
import static travel_agency.pick_trip.domain.dami.closed.DamiClosedNotice.text;
import static travel_agency.pick_trip.domain.dami.closed.DamiClosedNotice.told;
import static travel_agency.pick_trip.domain.dami.closed.DamiClosedNotice.toldInHistory;

import java.time.LocalDate;
import java.util.List;
import java.util.Set;
import java.util.stream.Stream;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import travel_agency.pick_trip.domain.dami.closed.DamiClosedDays.PlaceDays;
import travel_agency.pick_trip.domain.dami.closed.DamiClosedDays.Status;
import travel_agency.pick_trip.domain.dami.dto.request.DamiHistoryTurn;

class DamiClosedNoticeTest {

    private static final TripPeriod P = new TripPeriod(LocalDate.of(2027, 1, 11), 1);

    @Test
    @DisplayName("알리는 문장은 이름, 기간, 묻는 말로 만든다.")
    void textBuildsNotice() {
        // given
        List<String> titles = List.of("소수박물관");

        // when
        String notice = text(titles, P);

        // then
        assertThat(notice)
                .isEqualTo("소수박물관은 1월 11일과 12일 모두 쉬어요. 비슷한 곳으로 바꿀까요, 날짜를 옮길까요?");
    }

    @Test
    @DisplayName("이름이 여럿이면 쉼표로 잇고, 마지막 이름의 받침으로 조사를 고른다.")
    void textChoosesParticle() {
        // given
        List<String> several = List.of("소수박물관", "선비촌");
        List<String> withoutFinal = List.of("부석사");
        List<String> notHangul = List.of("카페 ABC");

        // when
        String severalNotice = text(several, P);
        String withoutFinalNotice = text(withoutFinal, P);
        String notHangulNotice = text(notHangul, P);

        // then
        assertThat(severalNotice).startsWith("소수박물관, 선비촌은 1월 11일과 12일 모두 쉬어요.");
        assertThat(withoutFinalNotice).startsWith("부석사는 ");
        assertThat(notHangulNotice).startsWith("카페 ABC은(는) ");
    }

    @Test
    @DisplayName("서버가 만든 문장은 담긴 이름을 모두 알린 것으로 본다.")
    void toldEveryTitleOfOwnText() {
        // given
        List<String> titles = List.of("부석사", "부석사 박물관", "St. Mary 카페 (2호점)");

        // when
        String notice = text(titles, P);

        // then
        assertThat(titles).allMatch(title -> told(title, P, notice));
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "소수박물관은 1월 11일과 12일 모두 쉬어요.",
            "소수박물관, 선비촌은 1월 11일과 12일 모두 쉬어요",
            "소수박물관과 선비촌은 1월 11일과 12일 모두 휴무예요.",
            "소수박물관도 1월 11일과 12일 모두 쉬네요!",
            "아쉽게도 소수박물관 역시 1월 11일과 12일 모두 쉬어요.",
            "소수박물관 1월 11일과 12일 모두 휴무입니다.",
            "소수박물관에는 못 가요, 1월 11일과 12일 모두 쉬거든요."
    })
    @DisplayName("모델이 쓴 문장도 이름, 기간, 쉰다는 말이 있으면 알린 것이다.")
    void toldModelSentence(String damiText) {
        // given
        String title = "소수박물관";

        // when
        boolean told = told(title, P, damiText);

        // then
        assertThat(told).isTrue();
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "부석사 박물관은 1월 11일과 12일 모두 쉬어요.",
            "부석사박물관은 1월 11일과 12일 모두 쉬어요.",
            "부석사 (분원)은 1월 11일과 12일 모두 쉬어요.",
            "부석사가든은 1월 11일과 12일 모두 쉬어요.",
            "영주부석사는 1월 11일과 12일 모두 쉬어요."
    })
    @DisplayName("이름이 더 긴 다른 장소의 일부이면 알린 것이 아니다.")
    void toldLongerTitleOnly(String damiText) {
        // given
        String title = "부석사";

        // when
        boolean told = told(title, P, damiText);

        // then
        assertThat(told).isFalse();
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "소수박물관은 월요일에 쉬니 둘째 날이 좋아요.",
            "소수박물관도 좋아요. 선비촌은 1월 11일과 12일 모두 쉬어요.",
            "소수박물관도 좋아요\n선비촌은 1월 11일과 12일 모두 쉬어요.",
            "소수박물관은 1월 11일과 12일 모두 열어요.",
            " "
    })
    @DisplayName("한 문장에 이름, 기간, 쉰다는 말이 모두 있지 않으면 알린 것이 아니다.")
    void toldIncompleteSentence(String damiText) {
        // given
        String title = "소수박물관";

        // when
        boolean told = told(title, P, damiText);

        // then
        assertThat(told).isFalse();
    }

    @Test
    @DisplayName("기간이 다르면 알린 것이 아니다.")
    void toldOtherPeriod() {
        // given
        String oneNight = text(List.of("소수박물관"), P);
        String november = "소수박물관은 11월 11일에 쉬어요.";
        TripPeriod dayTrip = new TripPeriod(LocalDate.of(2027, 1, 11), 0);

        // when
        boolean fromOneNight = told("소수박물관", dayTrip, oneNight);
        boolean fromNovember = told("소수박물관", dayTrip, november);

        // then
        assertThat(fromOneNight).isFalse();
        assertThat(fromNovember).isFalse();
    }

    @Test
    @DisplayName("지난 답 가운데 하나라도 알렸으면 알린 것이다.")
    void toldInAnyHistoryTurn() {
        // given
        List<DamiHistoryTurn> history = List.of(turn(null), turn(text(List.of("소수박물관"), P)), turn("좋아요."));

        // when
        boolean announced = toldInHistory("소수박물관", P, history);
        boolean other = toldInHistory("선비촌", P, history);

        // then
        assertThat(announced).isTrue();
        assertThat(other).isFalse();
    }

    @Test
    @DisplayName("알린 뒤 그대로 두기로 했으면 그대로 둔 것이다.")
    void keptAfterNotice() {
        // given
        List<DamiHistoryTurn> history = List.of(
                turn(text(List.of("소수박물관"), P)),
                turn(KEEP_TEXT + " 일정을 만들까요?"),
                turn("주차장이 있어요."));

        // when
        boolean result = kept(List.of("소수박물관"), P, history);

        // then
        assertThat(result).isTrue();
    }

    @Test
    @DisplayName("그대로 둔 뒤 닫힌 곳이 늘면 그대로 둔 것이 아니다.")
    void keptNewClosedPlaceAfterKeep() {
        // given
        List<DamiHistoryTurn> history = List.of(
                turn(text(List.of("소수박물관"), P)),
                turn(KEEP_TEXT + " 일정을 만들까요?"));

        // when
        boolean result = kept(List.of("소수박물관", "선비촌"), P, history);

        // then
        assertThat(result).isFalse();
    }

    @Test
    @DisplayName("그대로 둔 뒤 다시 알렸으면 그대로 둔 것이 아니다.")
    void keptNoticeAfterKeep() {
        // given
        List<DamiHistoryTurn> history = List.of(
                turn(text(List.of("소수박물관"), P)),
                turn(KEEP_TEXT + " 일정을 만들까요?"),
                turn(text(List.of("선비촌"), P)));

        // when
        boolean result = kept(List.of("소수박물관", "선비촌"), P, history);

        // then
        assertThat(result).isFalse();
    }

    @Test
    @DisplayName("알린 적이 없으면 그대로 둔 것이 아니다.")
    void keptWithoutNotice() {
        // given
        List<DamiHistoryTurn> history = List.of(
                turn(KEEP_TEXT + " 일정을 만들까요?"));

        // when
        boolean result = kept(List.of("소수박물관"), P, history);

        // then
        assertThat(result).isFalse();
    }

    @Test
    @DisplayName("알리기만 하고 그대로 두지 않았으면 그대로 둔 것이 아니다.")
    void keptWithoutKeep() {
        // given
        List<DamiHistoryTurn> history = List.of(
                turn(text(List.of("소수박물관"), P)));

        // when
        boolean result = kept(List.of("소수박물관"), P, history);

        // then
        assertThat(result).isFalse();
    }

    @Test
    @DisplayName("여러 번 그대로 두었으면 앞선 알림을 모두 센다.")
    void keptTwiceCountsEveryNotice() {
        // given
        List<DamiHistoryTurn> history = List.of(
                turn(text(List.of("소수박물관"), P)),
                turn(KEEP_TEXT + " 일정을 만들까요?"),
                turn(text(List.of("선비촌"), P)),
                turn(KEEP_TEXT + " 일정을 만들까요?"));

        // when
        boolean result = kept(List.of("소수박물관", "선비촌"), P, history);

        // then
        assertThat(result).isTrue();
    }

    @Test
    @DisplayName("지금 닫힌 곳이 없으면 그대로 둔 것이 아니다.")
    void keptWithoutClosedPlace() {
        // given
        List<DamiHistoryTurn> history = List.of(
                turn(text(List.of("소수박물관"), P)),
                turn(KEEP_TEXT + " 일정을 만들까요?"));

        // when
        boolean result = kept(List.of(), P, history);

        // then
        assertThat(result).isFalse();
    }

    @ParameterizedTest
    @ValueSource(strings = {"어서와요! 장터", "뭐 먹을까? 식당", "카페 바다."})
    @DisplayName("이름에 문장 부호가 있어도 서버가 만든 문장은 알린 것으로 보고, 그대로 두기도 안다.")
    void toldTitleWithSentencePunctuation(String title) {
        // given
        String notice = text(List.of(title), P);
        List<DamiHistoryTurn> history = List.of(turn(notice), turn(KEEP_TEXT));

        // when
        boolean alone = told(title, P, notice);
        boolean appended = told(title, P, "좋은 곳을 골랐어요.\n" + notice);
        boolean result = kept(List.of(title), P, history);

        // then
        assertThat(alone).isTrue();
        assertThat(appended).isTrue();
        assertThat(result).isTrue();
    }

    @Test
    @DisplayName("문장 부호가 있는 이름과 함께 알린 이름도 알린 것이다.")
    void toldTitlesListedWithPunctuation() {
        // given
        List<String> titles = List.of("소수박물관", "뭐 먹을까? 식당");

        // when
        String notice = text(titles, P);

        // then
        assertThat(titles).allMatch(title -> told(title, P, notice));
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "소수박물관은 1월 11일과 12일 모두 쉽니다.",
            "소수박물관은 1월 11일과 12일 모두 쉰다고 해요.",
            "소수박물관은 1월 11일과 12일 모두 쉴 예정이에요.",
            "소수박물관 쉽니다, 1월 11일과 12일 모두요."
    })
    @DisplayName("쉬다의 다른 활용형도 쉰다는 말로 본다.")
    void toldOtherClosedForms(String damiText) {
        // given
        String title = "소수박물관";

        // when
        boolean told = told(title, P, damiText);

        // then
        assertThat(told).isTrue();
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "소수박물관은 1월 11일과 12일 모두 못 가면 아쉬움이 남아요.",
            "소수박물관은 1월 11일과 12일 모두 못 가면 아쉬운 곳이에요.",
            "소수박물관은 1월 11일과 12일 모두 못 가면 아쉽죠.",
            "소수박물관은 1월 11일과 12일 모두 가기 쉽게 열려 있어요.",
            "소수박물관은 1월 11일과 12일 모두 가기 쉬운 곳이에요."
    })
    @DisplayName("아쉽다와 쉽다는 쉰다는 말이 아니다.")
    void toldRegretOrEasyWording(String damiText) {
        // given
        String title = "소수박물관";

        // when
        boolean told = told(title, P, damiText);

        // then
        assertThat(told).isFalse();
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "소수박물관은 1월 11일과 12일 모두 쉬지 않아요.",
            "소수박물관은 1월 11일과 12일 모두 쉬지는 않아요.",
            "소수박물관은 1월 11일과 12일 모두 안 쉬어요.",
            "소수박물관은 1월 11일과 12일 모두 안쉬어요.",
            "소수박물관은 1월 11일과 12일 모두 쉬는 날이 아니에요.",
            "소수박물관은 1월 11일과 12일 모두 휴무가 아니에요.",
            "소수박물관은 1월 11일과 12일 모두 휴무는 아니에요.",
            "소수박물관은 1월 11일과 12일 모두 휴무일이 아닙니다.",
            "소수박물관은 1월 11일과 12일 모두 쉬는 날이 없어요.",
            "소수박물관은 1월 11일과 12일 모두 휴무 없이 열어요.",
            "소수박물관은 1월 11일과 12일 모두 휴무가 없어요.",
            "소수박물관은 1월 11일과 12일 모두 휴무일이 없어요.",
            "소수박물관은 연중무휴라 1월 11일과 12일 모두 열어요."
    })
    @DisplayName("쉬지 않는다는 말은 쉰다고 알린 것이 아니다.")
    void toldNegatedClosing(String damiText) {
        assertThat(told("소수박물관", P, damiText)).isFalse();
    }

    @Test
    @DisplayName("쉬는 동안이라는 말이나 뒤에 붙은 부정은 쉰다고 알린 것을 지우지 않는다.")
    void toldClosingWithOtherWords() {
        assertThat(told("소수박물관", P, "소수박물관은 1월 11일과 12일 모두 이틀 동안 쉬어요.")).isTrue();
        assertThat(told("소수박물관", P, "소수박물관은 1월 11일과 12일 모두 쉬어요, 13일은 쉬지 않아요.")).isTrue();
    }

    @Test
    @DisplayName("그대로 둔 뒤 쉰다고만 다시 말했으면 그대로 둔 것이고, 바꿀지 다시 물었으면 아니다.")
    void keptClosedMentionedAfterKeep() {
        // given
        String mention = "소수박물관은 1월 11일과 12일 모두 쉬니 선비촌부터 들르면 좋아요.";
        List<DamiHistoryTurn> keep = List.of(turn(text(List.of("소수박물관"), P)), turn(KEEP_TEXT + " 일정을 만들까요?"));

        // when & then
        assertThat(kept(List.of("소수박물관"), P, plus(keep, mention))).isTrue();
        assertThat(kept(List.of("소수박물관"), P, plus(keep, mention + " 다른 곳으로 바꿀까요?"))).isFalse();
        assertThat(kept(List.of("소수박물관"), P, plus(keep, mention + " 날짜를 옮길까요?"))).isFalse();
    }

    private static List<DamiHistoryTurn> plus(List<DamiHistoryTurn> history, String dami) {
        return Stream.concat(history.stream(), Stream.of(turn(dami))).toList();
    }

    @Test
    @DisplayName("일부만 쉬는 곳은 날짜가 같은 곳끼리 알리고, 확인이 필요한 곳은 한 문장에 이름을 둘까지만 쓴다.")
    void partlyClosed_groupsPlaces() {
        // given
        LocalDate monday = LocalDate.of(2027, 1, 11);
        LocalDate tuesday = monday.plusDays(1);
        PlaceDays seowon = place("소수서원", Status.SOME_CLOSED, tuesday);
        PlaceDays temple = place("부석사", Status.SOME_CLOSED, monday);
        PlaceDays village = place("선비촌", Status.SOME_CLOSED, tuesday);
        PlaceDays unknown = place("무섬마을", Status.UNKNOWN);

        // when & then
        assertThat(partlyClosed(List.of(seowon, temple, village, unknown, place("소백산", Status.OPEN),
                place("소수박물관", Status.ALL_CLOSED, monday, tuesday)))).containsExactly(
                        "소수서원, 선비촌은 1월 12일(화)에 쉬어요.", "부석사는 1월 11일(월)에 쉬어요.",
                        "무섬마을은 가기 전에 쉬는 날을 확인해 보세요.");
        assertThat(partlyClosed(List.of(unknown, place("부석사", Status.UNKNOWN))))
                .containsExactly("무섬마을, 부석사는 가기 전에 쉬는 날을 확인해 보세요.");
        assertThat(partlyClosed(List.of(unknown, place("부석사", Status.UNKNOWN), place("선비촌", Status.UNKNOWN),
                place("소백산", Status.UNKNOWN)))).containsExactly("무섬마을, 부석사 외 2곳은 가기 전에 쉬는 날을 확인해 보세요.");
        assertThat(partlyClosed(List.of(place("소백산", Status.OPEN)))).isEmpty();
    }

    @Test
    @DisplayName("일부만 쉰다거나 확인하라는 문장은 어느 기간으로도 여행 내내 쉰다고 알린 것이 아니다.")
    void partlyClosed_isNotTold() {
        // given
        LocalDate monday = LocalDate.of(2027, 1, 11);
        String notice = String.join(" ", partlyClosed(List.of(place("소수서원", Status.SOME_CLOSED, monday, monday.plusDays(2)),
                place("무섬마을", Status.UNKNOWN))));

        // when & then
        for (int offset = 0; offset < 3; offset++) {
            for (int nights : new int[] {0, 1, 2, 5}) {
                TripPeriod period = new TripPeriod(monday.plusDays(offset), nights);
                assertThat(told("소수서원", period, notice)).isFalse();
                assertThat(told("무섬마을", period, notice)).isFalse();
            }
        }
    }

    /** 담이가 이렇게 말했을 때 이미 알린 것으로 보는 이름. */
    private static Set<String> toldBy(String dami, PlaceDays... places) {
        return partlyTold(List.of(places), List.of(turn(dami)));
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "소수서원은 1월 12일(화)에 쉬어요.",
            "부석사, 소수서원은 1월 12일(화)에 쉬어요.",
            "정했어요.\n소수서원은 1월 12일에 쉬니 첫날 들르세요!",
            "소수서원은 12일이 휴무예요."
    })
    @DisplayName("한 문장에 이름, 쉬는 날짜, 쉰다는 말이 있으면 일부 휴무를 알린 것이다.")
    void partlyTold_someClosed(String dami) {
        assertThat(toldBy(dami, place("소수서원", Status.SOME_CLOSED, LocalDate.of(2027, 1, 12))))
                .containsExactly("소수서원");
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "소수서원은 1월 11일(월)에 쉬어요.",
            "소수서원은 2월 12일(금)에 쉬어요.",
            "소수서원은 11월 12일에 쉬어요.",
            "소수서원은 1월 12일에 쉬지 않아요.",
            "소수서원 카페는 1월 12일(화)에 쉬어요.",
            "소수서원도 좋아요. 부석사는 1월 12일(화)에 쉬어요.",
            // 여행 내내 쉰다고 알린 뒤 기간이 바뀌어 하루만 쉬게 됐다.
            "소수서원은 1월 11일과 12일 모두 쉬어요. 비슷한 곳으로 바꿀까요, 날짜를 옮길까요?",
            "소수서원은 1월 12일에 쉬어요. 비슷한 곳으로 바꿀까요, 날짜를 옮길까요?"
    })
    @DisplayName("이름이나 쉬는 날짜가 다르거나 여행 내내 쉰다는 안내였으면 일부 휴무를 알린 것이 아니다.")
    void partlyTold_otherSentence(String dami) {
        assertThat(toldBy(dami, place("소수서원", Status.SOME_CLOSED, LocalDate.of(2027, 1, 12)))).isEmpty();
    }

    @Test
    @DisplayName("쉬는 날이 늘었으면 모두 알려야 알린 것이고, 서버가 줄여 적은 날짜는 적은 만큼만 본다.")
    void partlyTold_severalDates() {
        // given
        LocalDate day = LocalDate.of(2027, 1, 12);
        PlaceDays two = place("소수서원", Status.SOME_CLOSED, day, day.plusDays(7));
        PlaceDays five = place("소수서원", Status.SOME_CLOSED, day.datesUntil(day.plusDays(5)).toArray(LocalDate[]::new));

        // when & then
        assertThat(toldBy("소수서원은 1월 12일(화)에 쉬어요.", two)).isEmpty();
        assertThat(toldBy("소수서원은 1월 12일과 19일에 쉬어요.", two)).hasSize(1);
        assertThat(toldBy(partlyClosed(List.of(five)).getFirst(), five)).hasSize(1);
    }

    @Test
    @DisplayName("쉬는 날을 확인하라고 했으면 알린 것이고, 이름 없이 수로만 적은 곳은 그 수까지 알린 것으로 본다.")
    void partlyTold_unknown() {
        // given
        PlaceDays[] four = {place("무섬마을", Status.UNKNOWN), place("부석사", Status.UNKNOWN),
                place("선비촌", Status.UNKNOWN), place("소백산", Status.UNKNOWN)};
        PlaceDays[] five = Stream.concat(Stream.of(four), Stream.of(place("희방폭포", Status.UNKNOWN))).toArray(PlaceDays[]::new);
        String notice = partlyClosed(List.of(four)).getFirst();

        // when & then
        assertThat(toldBy(notice, four)).hasSize(4);
        assertThat(toldBy(notice, five)).containsExactlyInAnyOrder("무섬마을", "부석사");
        assertThat(toldBy("무섬마을은 쉬는 날 확인이 필요해요.", four)).containsExactly("무섬마을");
        assertThat(toldBy("무섬마을은 산책하기 좋아요.", four)).isEmpty();
        // 이력은 앱이 보내므로 터무니없는 수가 와도 답은 해야 한다.
        assertThat(toldBy("무섬마을 외 99999999999곳은 쉬는 날을 확인해 보세요.", four)).containsExactly("무섬마을");
    }

    private static PlaceDays place(String title, Status status, LocalDate... closedOn) {
        return new PlaceDays(title, title, status, List.of(closedOn));
    }

    private static DamiHistoryTurn turn(String dami) {
        return new DamiHistoryTurn("응", dami, List.of());
    }
}
