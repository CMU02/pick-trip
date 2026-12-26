package travel_agency.pick_trip.domain.dami.service;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import travel_agency.pick_trip.domain.content.dto.response.ContentSummaryResponse;
import travel_agency.pick_trip.domain.content.entity.ContentCategory;
import travel_agency.pick_trip.domain.dami.dto.request.DamiBasketItem;
import travel_agency.pick_trip.domain.dami.dto.request.DamiHistoryTurn;
import travel_agency.pick_trip.domain.dami.dto.request.DamiMessageRequest;
import travel_agency.pick_trip.domain.dami.dto.request.DamiTrip;
import travel_agency.pick_trip.domain.dami.dto.request.DamiTripDate;
import travel_agency.pick_trip.domain.dami.dto.response.DamiAction;
import travel_agency.pick_trip.domain.dami.dto.response.DamiActionType;
import travel_agency.pick_trip.domain.dami.dto.response.DamiPlace;

class DamiSpokenTripTest {

    private static final LocalDate TODAY = LocalDate.of(2026, 12, 12);
    /** 모델이 "1월 11일"을 이미 지난 올해 날짜로 냈다. */
    private static final LocalDate PAST = LocalDate.of(2026, 1, 11);

    /** 모델이 사용자의 말을 그대로 되받아 말했을 때, 서버가 새로 채운 action 만 본다. */
    private static List<DamiAction> filled(String message, DamiTrip trip, List<DamiAction> proposed,
                                           DamiPlace... places) {
        return filled(message, message, Set.of(), trip, List.of(), proposed, places);
    }

    private static List<DamiAction> filled(String message, String modelText, Set<String> chosenParts, DamiTrip trip,
                                           List<String> history, List<DamiAction> proposed, DamiPlace... places) {
        List<DamiAction> completed = new ArrayList<>(DamiSpokenTrip.complete(new DamiMessageRequest(message,
                history.stream().map(user -> new DamiHistoryTurn(user, "네", List.of())).toList(), trip, TODAY),
                modelText, chosenParts, proposed, List.of(places)));
        completed.removeAll(proposed);
        return completed;
    }

    private static DamiAction date(LocalDate start, Integer nights) {
        return new DamiAction(DamiActionType.SET_TRIP_DATE, null, start, nights, null, null, null, null, null, null, null);
    }

    private static DamiAction region(String region) {
        return new DamiAction(DamiActionType.SET_REGION, region, null, null, null, null, null, null, null, null, null);
    }

    private static DamiTrip trip(String region, DamiTripDate date, String... basketIds) {
        return new DamiTrip(region, date, null, null, null, null,
                Arrays.stream(basketIds).map(id -> new DamiBasketItem(id, null, null, null)).toList());
    }

    private static DamiPlace place(String region) {
        return new DamiPlace(new ContentSummaryResponse("1", "장소", 12, null, null, 35.0, 127.0,
                ContentCategory.NATURE, null, false, region, null, 60), "이유");
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', value = {
            "영주 1월 11일 출발 1박 2일로 갈래                 | 2027-01-11 | 1",
            "1월 11일에 영주 1박 2일로 가려고                    | 2027-01-11 | 1",
            "1월 11일에 영주 1박 2일                             | 2027-01-11 | 1",
            "2월 3일에 하동 당일치기로 부모님이랑 가요           | 2027-02-03 | 0",
            "영주 1박 2일, 1월 11일 출발                         | 2027-01-11 | 1",
            "1월 11일 영주 1박 2일                               | 2027-01-11 | 1",
            "1월 11일(월) 1박 2일                                | 2027-01-11 | 1",
            "1월 11일 (월요일)에 영주 1박 2일                    | 2027-01-11 | 1",
            "제1박물관 들르게 1월 11일부터 2박                   | 2027-01-11 | 2",
            "1월11일에 당일치기로 다녀올게                      | 2027-01-11 | 0",
            "12월 12일부터 2박                                   | 2026-12-12 | 2",
            "1월 11일부터 1박 2일 동안 가요                       | 2027-01-11 | 1",
            "12월 11일부터 2박                                   | 2027-12-11 | 2",
            "내년 1월 11일, 1박 2일                              | 2027-01-11 | 1",
            "2027년 1월 11일부터 1박 2일 부모님이랑 가요          | 2027-01-11 | 1"})
    @DisplayName("모델이 지난 날짜를 냈으면 말한 날짜를 오늘 이후 가장 가까운 날로 바꾼다.")
    void complete_dateAndNights_added(String message, LocalDate start, int nights) {
        assertThat(filled(message, trip("YEONGJU", null), List.of(date(PAST, null)))).singleElement()
                .satisfies(action -> {
                    assertThat(action.type()).isEqualTo(DamiActionType.SET_TRIP_DATE);
                    assertThat(action.startDate()).isEqualTo(start);
                    assertThat(action.nights()).isEqualTo(nights);
                });
    }

    @ParameterizedTest
    @ValueSource(strings = {"1월 11일에 갈래", "1박 2일로 갈래", "1월 11일이나 1월 12일에 1박", "1월 11일이나 12일에 1박",
            "1월 11일에 1박이나 2박", "2월 30일부터 1박", "2월 29일부터 1박", "13월 1일부터 1박",
            "1월 11일 말고 1박 2일로 다른 날 가자", "1월 11일은 빼고 1박 2일로", "1월 11일은 1박 2일 안 돼",
            "1월 11일 1박 2일은 취소할래", "1월 11일 1박 2일 아니야", "만약 1월 11일에 1박 2일로 가면 추워?",
            "1월 11일 말고 다른 날 1박", "1월 11일에 1박 2일 고민 중이야", "음력 1월 11일에 1박 2일", "1월 11일에 1박 2일은 싫어",
            "1월 11일에 사과 2박스 사러 가", "1월 11일까지 1박 2일로 갈래", "1월 11일에 돌아오는 1박 2일", "1월 11일 이후로 1박 2일", "1월 11일 전에 1박 2일",
            "1월 11일은 싫고 1박 2일로", "1월 11일은 바빠서 다음 주에 1박 2일", "1월 11일쯤 1박 2일",
            "1월 11일이 생일인데 1박 2일로 가자", "친구가 1월 11일에 1박 2일로 간대", "28년 1월 11일부터 1박",
            "1월 11일에 도착하는 1박 2일", "1월 11일에는 못 가고 1박 2일로", "1월 11일, 12일 중에 1박",
            "작년 1월 11일에 1박 2일로 다녀왔어", "내년 12월 20일부터 1박", "2028년 1월 11일부터 1박"})
    @DisplayName("출발일로 말한 것이 아니거나, 날짜나 박 수가 하나가 아니거나, 없는 날짜이거나, 부정·가정·지난 이야기면 채우지 않는다.")
    void complete_ambiguousDate_notAdded(String message) {
        assertThat(filled(message, trip("YEONGJU", null), List.of(date(PAST, null)))).isEmpty();
    }

    @Test
    @DisplayName("모델이 같은 날짜를 말하지 않았거나 달력을 골랐으면 되물은 것일 수 있어 채우지 않는다.")
    void complete_modelDidNotConfirmDate_notFilled() {
        String message = "1월 11일에 영주 1박 2일";
        DamiTrip trip = trip("YEONGJU", null);
        List<DamiAction> past = List.of(date(PAST, 1));

        assertThat(filled(message, "1월 11일 출발로 정했어요.", Set.of("PlaceCard"), trip, List.of(), past)).hasSize(1);
        assertThat(filled(message, "언제 출발하세요?", Set.of(), trip, List.of(), past)).isEmpty();
        assertThat(filled(message, "11월 11일 출발로 정했어요.", Set.of(), trip, List.of(), past)).isEmpty();
        assertThat(filled(message, "1월 11일 출발이 맞나요?", Set.of("DatePicker"), trip, List.of(), past)).isEmpty();
    }

    @ParameterizedTest
    @ValueSource(strings = {"1월 11일에 소수서원 열어?", "1월 11일에 축제 있어?", "1월 11일에 회사 행사가 있어", "1월 11일에 가기 싫어",
            "1월 11일 출발 1박 2일"})
    @DisplayName("모델이 날짜 action을 내지 않았으면 날짜를 말한 메시지라도 정하지 않는다.")
    void complete_noDateAction_notFilled(String message) {
        assertThat(filled(message, "1월 11일은 월요일이에요.", Set.of(), trip("YEONGJU", null), List.of("영주 1박 2일"),
                List.of())).isEmpty();
    }

    @ParameterizedTest
    @ValueSource(strings = {"1월 11일", "1월 11일.", "1월 11일이요", "1월 11일이야!", "1월 11일로 할게", "출발은 1월 11일이에요"})
    @DisplayName("날짜만 답하면 박 수는 모델이 낸 값, 이력에서 가장 최근에 말한 값 순서로 쓴다.")
    void complete_dateOnly_nightsFromModelThenHistory(String message) {
        DamiTrip trip = trip("YEONGJU", null);
        List<String> history = List.of("3박 4일로 갈래", "영주 1박 2일로 갈래", "부모님이랑 가요");
        LocalDate start = LocalDate.of(2027, 1, 11);

        assertThat(filled(message, message, Set.of(), trip, history, List.of(date(PAST, 2)))).containsExactly(date(start, 2));
        assertThat(filled(message, message, Set.of(), trip, history, List.of(date(PAST, null)))).containsExactly(date(start, 1));
        assertThat(filled("1월 11일 2박스", "1월 11일", Set.of(), trip, history, List.of(date(PAST, null)))).isEmpty();
        assertThat(filled(message, message, Set.of(), trip, List.of("영주로 갈래"), List.of(date(PAST, null)))).isEmpty();
        assertThat(filled(message, message, Set.of(), trip, List.of("1박이나 2박"), List.of(date(PAST, null)))).isEmpty();
        assertThat(filled(message, message, Set.of(), trip, List.of("2박", "1박은 말고"), List.of(date(PAST, null)))).isEmpty();
    }

    @Test
    @DisplayName("모델이 낸 값이 유효하면 그대로 두고, 박 수만 틀렸으면 박 수만 채운다.")
    void complete_validModelValues_kept() {
        DamiTrip trip = trip("YEONGJU", null);
        LocalDate start = LocalDate.of(2027, 1, 12);

        assertThat(filled("1월 11일 1박 2일", trip, List.of(date(start, 2)))).isEmpty();
        assertThat(filled("1월 11일 1박 2일", trip, List.of(date(start, null)))).containsExactly(date(start, 1));
        assertThat(filled("1월 11일 45박", trip, List.of(date(start, 45)))).isEmpty();
        assertThat(filled("1박 2일로 갈래", trip, List.of(date(null, 1)))).isEmpty();
        assertThat(filled("2026년 1월 11일 1박 2일", trip, List.of(date(PAST, 1)))).isEmpty();
        assertThat(filled("올해 1월 11일 1박 2일", trip, List.of(date(PAST, 1)))).isEmpty();
    }

    @Test
    @DisplayName("날짜를 바꾸면서 박 수를 말하지 않았으면 이력보다 지금 값을 쓴다.")
    void complete_dateKnown_keepsNights() {
        DamiTrip trip = trip("YEONGJU", new DamiTripDate(LocalDate.of(2027, 1, 20), 2));

        assertThat(filled("1월 11일로 옮길래", "1월 11일로 옮겼어요.", Set.of(), trip, List.of("1박 2일"),
                List.of(date(PAST, null)))).containsExactly(date(LocalDate.of(2027, 1, 11), 2));
    }

    @Test
    @DisplayName("모델이 알 수 없는 지역을 냈으면 이번 메시지가 말한 지역 하나로 채우고, 부정했거나 여럿이면 채우지 않는다.")
    void complete_unknownRegion_filledFromMessage() {
        DamiTrip none = trip(null, null);
        List<DamiAction> unknown = List.of(region("47210"));

        assertThat(filled("영주로 볼래", none, unknown)).containsExactly(region("YEONGJU"));
        assertThat(filled("영주로 볼래", none, List.of(region(null)))).containsExactly(region("YEONGJU"));
        assertThat(filled("영주로 볼래", none, List.of(region("영주")))).isEmpty();
        assertThat(filled("영주 말고 다른 데", none, unknown)).isEmpty();
        assertThat(filled("영주는 빼고 볼래", none, unknown)).isEmpty();
        assertThat(filled("영주나 하동", none, unknown)).isEmpty();
        assertThat(filled("거기로 볼래", none, unknown)).isEmpty();
        assertThat(filled("영주 제외하고 추천해 줘", none, unknown)).isEmpty();
        assertThat(filled("영주는 싫어", none, unknown)).isEmpty();
        assertThat(filled("영주는 빼 줘", none, unknown)).isEmpty();
        // 지원하지 않는 다른 지역으로 가려는 말이다.
        assertThat(filled("영주 옆 안동으로 갈래", none, List.of(region("안동")))).isEmpty();
        assertThat(filled("영주 옆 안동으로 갈래", none, List.of(region("ANDONG")))).isEmpty();
        assertThat(filled("영주로 볼래", none, List.of(region("경북 영주시")))).containsExactly(region("YEONGJU"));
        assertThat(filled("영주로 볼래", none, List.of(region("yeongju-si")))).containsExactly(region("YEONGJU"));
    }

    @Test
    @DisplayName("말한 지역의 장소만 추천했으면 지역을 보탠다.")
    void complete_spokenRegion_added() {
        assertThat(filled("영주 1박 2일, 부모님과 함께 가요", trip(null, null), List.of(),
                place("YEONGJU"), place("YEONGJU"))).singleElement().satisfies(action -> {
                    assertThat(action.type()).isEqualTo(DamiActionType.SET_REGION);
                    assertThat(action.region()).isEqualTo("YEONGJU");
                });
    }

    @Test
    @DisplayName("지역이 분명하지 않거나, 이미 정했거나, 담아 둔 곳이 있으면 지역을 보태지 않는다.")
    void complete_unclearRegion_notAdded() {
        DamiTrip none = trip(null, null);

        assertThat(filled("부모님과 갈 곳 추천해 줘", none, List.of(), place("YEONGJU"))).isEmpty();
        assertThat(filled("영주 어때?", none, List.of())).isEmpty();
        assertThat(filled("영주 어때?", none, List.of(), place("YEONGJU"), place("HADONG"))).isEmpty();
        assertThat(filled("영주랑 하동 중에 어디가 좋아?", none, List.of(), place("YEONGJU"))).isEmpty();
        assertThat(filled("영주로 갈래", none, List.of(region("YEONGJU")), place("YEONGJU"))).isEmpty();
        assertThat(filled("영주로 갈래", trip("HADONG", null), List.of(), place("YEONGJU"))).isEmpty();
        // 지역을 바꾸면 바구니가 비므로 담아 둔 것을 지우지 않는다.
        assertThat(filled("영주로 갈래", trip(null, null, "9"), List.of(), place("YEONGJU"))).isEmpty();
    }
}
