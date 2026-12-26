package travel_agency.pick_trip.domain.dami.service;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDate;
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
import travel_agency.pick_trip.domain.dami.dto.request.DamiMessageRequest;
import travel_agency.pick_trip.domain.dami.dto.request.DamiTrip;
import travel_agency.pick_trip.domain.dami.dto.request.DamiTripDate;
import travel_agency.pick_trip.domain.dami.dto.response.DamiAction;
import travel_agency.pick_trip.domain.dami.dto.response.DamiActionType;
import travel_agency.pick_trip.domain.dami.dto.response.DamiPlace;

class DamiSpokenTripTest {

    private static final LocalDate TODAY = LocalDate.of(2026, 12, 12);

    private static List<DamiAction> missed(String message, DamiTrip trip, Set<DamiActionType> proposed,
                                           DamiPlace... places) {
        return DamiSpokenTrip.missed(new DamiMessageRequest(message, List.of(), trip, TODAY), proposed,
                List.of(places));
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
            "1월11일에 당일치기로 다녀올게                      | 2027-01-11 | 0",
            "12월 12일부터 2박                                   | 2026-12-12 | 2",
            "1월 11일부터 1박 2일 동안 가요                       | 2027-01-11 | 1",
            "12월 11일부터 2박                                   | 2027-12-11 | 2",
            "내년 1월 11일, 1박 2일                              | 2027-01-11 | 1",
            "2027년 1월 11일부터 1박 2일 부모님이랑 가요          | 2027-01-11 | 1"})
    @DisplayName("날짜와 박 수를 하나씩 말했으면 오늘 이후 가장 가까운 날로 날짜를 보탠다.")
    void missed_dateAndNights_added(String message, LocalDate start, int nights) {
        assertThat(missed(message, trip("YEONGJU", null), Set.of(DamiActionType.SET_REGION))).singleElement()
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
            "작년 1월 11일에 1박 2일로 다녀왔어", "내년 12월 20일부터 1박", "2028년 1월 11일부터 1박"})
    @DisplayName("날짜나 박 수가 하나가 아니거나, 없는 날짜이거나, 부정·가정·지난 이야기면 보태지 않는다.")
    void missed_ambiguousDate_notAdded(String message) {
        assertThat(missed(message, trip("YEONGJU", null), Set.of())).isEmpty();
    }

    @Test
    @DisplayName("이미 날짜가 있거나 모델이 날짜를 냈으면 보태지 않는다.")
    void missed_dateKnown_notAdded() {
        String message = "1월 11일 출발 1박 2일";

        assertThat(missed(message, trip("YEONGJU", new DamiTripDate(LocalDate.of(2027, 1, 20), 1)), Set.of())).isEmpty();
        assertThat(missed(message, trip("YEONGJU", null), Set.of(DamiActionType.SET_TRIP_DATE))).isEmpty();
    }

    @Test
    @DisplayName("말한 지역의 장소만 추천했으면 지역을 보탠다.")
    void missed_spokenRegion_added() {
        assertThat(missed("영주 1박 2일, 부모님과 함께 가요", trip(null, null), Set.of(DamiActionType.SET_COMPANION),
                place("YEONGJU"), place("YEONGJU"))).singleElement().satisfies(action -> {
                    assertThat(action.type()).isEqualTo(DamiActionType.SET_REGION);
                    assertThat(action.region()).isEqualTo("YEONGJU");
                });
    }

    @Test
    @DisplayName("지역이 분명하지 않거나, 이미 정했거나, 담아 둔 곳이 있으면 지역을 보태지 않는다.")
    void missed_unclearRegion_notAdded() {
        DamiTrip none = trip(null, null);

        assertThat(missed("부모님과 갈 곳 추천해 줘", none, Set.of(), place("YEONGJU"))).isEmpty();
        assertThat(missed("영주 어때?", none, Set.of())).isEmpty();
        assertThat(missed("영주 어때?", none, Set.of(), place("YEONGJU"), place("HADONG"))).isEmpty();
        assertThat(missed("영주랑 하동 중에 어디가 좋아?", none, Set.of(), place("YEONGJU"))).isEmpty();
        assertThat(missed("영주로 갈래", none, Set.of(DamiActionType.SET_REGION), place("YEONGJU"))).isEmpty();
        assertThat(missed("영주로 갈래", trip("HADONG", null), Set.of(), place("YEONGJU"))).isEmpty();
        // 지역을 바꾸면 바구니가 비므로 담아 둔 것을 지우지 않는다.
        assertThat(missed("영주로 갈래", trip(null, null, "9"), Set.of(), place("YEONGJU"))).isEmpty();
    }
}
