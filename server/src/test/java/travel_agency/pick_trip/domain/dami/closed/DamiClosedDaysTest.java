package travel_agency.pick_trip.domain.dami.closed;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertTimeoutPreemptively;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.BDDMockito.given;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;

import java.time.Duration;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.NullAndEmptySource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.test.util.ReflectionTestUtils;
import travel_agency.pick_trip.domain.content.entity.ContentCategory;
import travel_agency.pick_trip.domain.content.entity.ContentDetail;
import travel_agency.pick_trip.domain.content.entity.TravelContent;
import travel_agency.pick_trip.domain.content.repository.ContentDetailRepository;
import travel_agency.pick_trip.domain.content.repository.TravelContentRepository;
import travel_agency.pick_trip.domain.dami.closed.DamiClosedDays.PlaceDays;
import travel_agency.pick_trip.domain.dami.closed.DamiClosedDays.Status;
import travel_agency.pick_trip.domain.itinerary.service.PublicHolidayService;
import travel_agency.pick_trip.domain.region.Region;

class DamiClosedDaysTest {

    private static final LocalDate MONDAY = LocalDate.of(2027, 1, 11);
    private static final TripPeriod DAY_TRIP = new TripPeriod(MONDAY, 0);
    private static final TripPeriod ONE_NIGHT = new TripPeriod(MONDAY, 1);

    private final TravelContentRepository contentRepository = mock(TravelContentRepository.class);
    private final ContentDetailRepository detailRepository = mock(ContentDetailRepository.class);
    private final PublicHolidayService holidayService = mock(PublicHolidayService.class);
    private final DamiClosedDays closedDays = new DamiClosedDays(contentRepository, detailRepository, holidayService);

    private final List<TravelContent> contents = new ArrayList<>();
    private final List<ContentDetail> details = new ArrayList<>();

    @BeforeEach
    void stubRepositories() {
        given(contentRepository.findAllById(any())).willReturn(contents);
        given(detailRepository.findAllById(any())).willReturn(details);
        given(holidayService.findDates()).willReturn(Set.of(LocalDate.of(2027, 1, 1)));
    }

    @Test
    @DisplayName("기간 내내 쉬는 곳은 ALL_CLOSED다.")
    void check_closedEveryDay_allClosed() {
        // given
        place("1", ContentCategory.CULTURE, "매주 월요일", null);

        // when
        PlaceDays result = checkOne(DAY_TRIP);

        // then
        assertThat(result.status()).isEqualTo(Status.ALL_CLOSED);
        assertThat(result.closedOn()).containsExactly(MONDAY);
        assertThat(result.title()).isEqualTo("장소1");
    }

    @Test
    @DisplayName("하루만 쉬는 곳은 SOME_CLOSED다.")
    void check_closedOneDay_someClosed() {
        // given
        place("1", ContentCategory.CULTURE, "매주 월요일", null);

        // when
        PlaceDays result = checkOne(ONE_NIGHT);

        // then
        assertThat(result.status()).isEqualTo(Status.SOME_CLOSED);
        assertThat(result.closedOn()).containsExactly(MONDAY);
    }

    @Test
    @DisplayName("휴무가 없는 곳은 OPEN이다.")
    void check_noRestDay_open() {
        // given
        place("1", ContentCategory.CULTURE, "연중무휴", null);

        // when
        PlaceDays result = checkOne(ONE_NIGHT);

        // then
        assertThat(result.status()).isEqualTo(Status.OPEN);
        assertThat(result.closedOn()).isEmpty();
    }

    @Test
    @DisplayName("휴무일 정보 없이 상시 개방인 곳은 OPEN이다.")
    void check_alwaysOpenHours_open() {
        // given
        place("1", ContentCategory.NATURE, null, "상시개방");

        // when
        PlaceDays result = checkOne(ONE_NIGHT);

        // then
        assertThat(result.status()).isEqualTo(Status.OPEN);
    }

    @ParameterizedTest
    @NullAndEmptySource
    @ValueSource(strings = "매월 첫째 월요일")
    @DisplayName("휴무일을 읽을 수 없으면 UNKNOWN이다.")
    void check_unreadableRestDate_unknown(String restDate) {
        // given
        place("1", ContentCategory.CULTURE, restDate, "09:00~18:00");

        // when
        PlaceDays result = checkOne(ONE_NIGHT);

        // then
        assertThat(result.status()).isEqualTo(Status.UNKNOWN);
        assertThat(result.closedOn()).isEmpty();
    }

    @Test
    @DisplayName("공휴일에 쉬는 곳은 공휴일에 닫는다.")
    void check_publicHoliday_closed() {
        // given
        place("1", ContentCategory.CULTURE, "공휴일", null);

        // when
        PlaceDays result = checkOne(new TripPeriod(LocalDate.of(2027, 1, 1), 0));

        // then
        assertThat(result.status()).isEqualTo(Status.ALL_CLOSED);
    }

    @Test
    @DisplayName("여행 기간에 열리지 않는 축제는 ALL_CLOSED다.")
    void check_festivalOutsidePeriod_allClosed() {
        // given
        festival("20270501", "20270505", null);

        // when
        PlaceDays result = checkOne(ONE_NIGHT);

        // then
        assertThat(result.status()).isEqualTo(Status.ALL_CLOSED);
        assertThat(result.closedOn()).containsExactly(MONDAY, MONDAY.plusDays(1));
    }

    @Test
    @DisplayName("여행 기간에 열리는 축제는 휴무일이 없어도 OPEN이다.")
    void check_festivalInsidePeriod_open() {
        // given
        festival("20270101", "20270131", null);

        // when
        PlaceDays result = checkOne(ONE_NIGHT);

        // then
        assertThat(result.status()).isEqualTo(Status.OPEN);
    }

    @Test
    @DisplayName("축제 기간 안이라도 휴무 요일에는 닫는다.")
    void check_festivalRestDay_someClosed() {
        // given
        festival("20270101", "20270111", "매주 월요일");

        // when
        PlaceDays result = checkOne(new TripPeriod(MONDAY.minusDays(1), 2));

        // then
        assertThat(result.status()).isEqualTo(Status.SOME_CLOSED);
        assertThat(result.closedOn()).containsExactly(MONDAY, MONDAY.plusDays(1));
    }

    @Test
    @DisplayName("기간을 모르는 축제는 UNKNOWN이다.")
    void check_festivalWithoutPeriod_unknown() {
        // given
        festival(null, null, "연중무휴");

        // when
        PlaceDays result = checkOne(ONE_NIGHT);

        // then
        assertThat(result.status()).isEqualTo(Status.UNKNOWN);
    }

    @Test
    @DisplayName("상세 정보가 없으면 UNKNOWN이다.")
    void check_noDetailRow_unknown() {
        // given
        contents.add(content("1", ContentCategory.CULTURE));

        // when
        PlaceDays result = checkOne(ONE_NIGHT);

        // then
        assertThat(result.status()).isEqualTo(Status.UNKNOWN);
    }

    @Test
    @DisplayName("받은 ID 순서대로 주고 DB에 없는 ID는 뺀다.")
    void check_keepsInputOrderAndDropsMissingIds() {
        // given
        place("1", ContentCategory.CULTURE, "연중무휴", null);
        place("2", ContentCategory.CULTURE, "연중무휴", null);

        // when
        List<PlaceDays> result = closedDays.check(List.of("2", "없는곳", "1"), ONE_NIGHT);

        // then
        assertThat(result).extracting(PlaceDays::contentId).containsExactly("2", "1");
    }

    @Test
    @DisplayName("기간 내내 쉬는 곳의 ID만 고른다.")
    void closedThroughout_onlyAllClosed() {
        // given
        place("1", ContentCategory.CULTURE, "매주 월요일", null);
        place("2", ContentCategory.CULTURE, "매주 월요일, 화요일", null);

        // when
        Set<String> result = closedDays.closedThroughout(List.of("1", "2"), ONE_NIGHT);

        // then
        assertThat(result).containsExactly("2");
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', value = {
            "매주 월요일, 매월 첫째 화요일 | 2027-02-02",
            "매월 첫째 월요일, 1월 1일 | 2027-02-01",
            "연중무휴 (격주 화요일 제외) | 2027-02-02",
            "1월 1일, 둘째 주 화요일 | 2027-02-09",
            "1월 1일, 비정기 휴무 | 2027-02-02"
    })
    @DisplayName("일부만 읽히는 휴무일은 연다고 말하지 않고 UNKNOWN이다.")
    void check_partlyReadRestDate_unknown(String restDate, LocalDate date) {
        // given
        place("1", ContentCategory.CULTURE, restDate, null);

        // when
        PlaceDays result = checkOne(new TripPeriod(date, 0));

        // then
        assertThat(result.status()).isEqualTo(Status.UNKNOWN);
    }

    @Test
    @DisplayName("일부만 읽혀도 읽힌 휴무에 걸리면 ALL_CLOSED다.")
    void check_partlyReadRestDate_keepsClosed() {
        // given
        place("1", ContentCategory.CULTURE, "매주 월요일, 매월 첫째 화요일", null);

        // when
        PlaceDays result = checkOne(new TripPeriod(LocalDate.of(2027, 2, 1), 0));

        // then
        assertThat(result.status()).isEqualTo(Status.ALL_CLOSED);
    }

    @ParameterizedTest
    @ValueSource(strings = {"매월 첫째 월요일", "우천 시 휴장", "1월 1일, 비정기 휴무"})
    @DisplayName("축제 기간 안이어도 휴무일을 다 읽지 못하면 UNKNOWN이다.")
    void check_festivalUnreadableRestDate_unknown(String restDate) {
        // given
        festival("20270101", "20270131", restDate);

        // when
        PlaceDays result = checkOne(ONE_NIGHT);

        // then
        assertThat(result.status()).isEqualTo(Status.UNKNOWN);
    }

    @Test
    @DisplayName("축제의 휴무일이 태그뿐이면 빈 것으로 보고 OPEN이다.")
    void check_festivalBlankRestDate_open() {
        // given
        festival("20270101", "20270131", "<br>");

        // when
        PlaceDays result = checkOne(ONE_NIGHT);

        // then
        assertThat(result.status()).isEqualTo(Status.OPEN);
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', value = {"20270101 | ", " | 20270131", "2027-01-01 | 20270131", "20270101 | 20270231x",
            "20270131 | 20270101"})
    @DisplayName("축제 날짜가 한쪽만 있거나 형식이 틀리거나 시작일이 종료일보다 늦으면 UNKNOWN이다.")
    void check_festivalBrokenPeriod_unknown(String startDate, String endDate) {
        // given
        festival(startDate, endDate, null);

        // when
        PlaceDays result = checkOne(ONE_NIGHT);

        // then
        assertThat(result.status()).isEqualTo(Status.UNKNOWN);
    }

    @ParameterizedTest
    @ValueSource(strings = {"상시개방 (매주 월요일 휴관)", "상시개방(동절기 휴장)", "24시간 전 예약 필수",
            "연중무휴 (설날 휴무)"})
    @DisplayName("이용 시간에 휴무나 예약 이야기가 있으면 늘 연다고 보지 않는다.")
    void check_conditionalAlwaysOpen_unknown(String useTime) {
        // given
        place("1", ContentCategory.NATURE, null, useTime);

        // when
        PlaceDays result = checkOne(ONE_NIGHT);

        // then
        assertThat(result.status()).isEqualTo(Status.UNKNOWN);
    }

    @ParameterizedTest
    @ValueSource(strings = {"상시개방", "연중무휴", "연중 무휴", "24시간", "상시 운영 가능", "24시간 개방", "제한 없음"})
    @DisplayName("조건 없이 늘 여는 이용 시간은 OPEN이다.")
    void check_plainAlwaysOpen_open(String useTime) {
        // given
        place("1", ContentCategory.NATURE, "", useTime);

        // when
        PlaceDays result = checkOne(ONE_NIGHT);

        // then
        assertThat(result.status()).isEqualTo(Status.OPEN);
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', value = {
            "공휴일 | 2028-03-07 | 0",
            "법정공휴일 | 2028-03-07 | 0",
            "1월 1일, 관공서의 휴일 | 2028-03-07 | 0",
            "공휴일 | 2027-12-31 | 1"
    })
    @DisplayName("여행하는 해의 공휴일 자료가 없으면 UNKNOWN이다.")
    void check_missingHolidayData_unknown(String restDate, LocalDate startDate, int nights) {
        // given
        place("1", ContentCategory.CULTURE, restDate, null);

        // when
        PlaceDays result = checkOne(new TripPeriod(startDate, nights));

        // then
        assertThat(result.status()).isEqualTo(Status.UNKNOWN);
    }

    @ParameterizedTest
    @CsvSource({"2027-01-11, 0", "2027-12-31, 1"})
    @DisplayName("여행하는 해의 공휴일 자료가 모두 있으면 OPEN이다.")
    void check_holidayDataPresent_open(LocalDate startDate, int nights) {
        // given
        given(holidayService.findDates()).willReturn(Set.of(LocalDate.of(2027, 3, 1), LocalDate.of(2028, 3, 1)));
        place("1", ContentCategory.CULTURE, "공휴일", null);

        // when
        PlaceDays result = checkOne(new TripPeriod(startDate, nights));

        // then
        assertThat(result.status()).isEqualTo(Status.OPEN);
    }

    @Test
    @DisplayName("볼 장소가 없으면 DB를 읽지 않는다.")
    void check_noIds_doesNotRead() {
        // when
        List<PlaceDays> result = closedDays.check(List.of(), ONE_NIGHT);

        // then
        assertThat(result).isEmpty();
        verifyNoInteractions(contentRepository, detailRepository, holidayService);
    }

    @Test
    @DisplayName("같은 ID는 처음 자리에 한 번만 준다.")
    void check_duplicateIds_once() {
        // given
        place("1", ContentCategory.CULTURE, "연중무휴", null);
        place("2", ContentCategory.CULTURE, "연중무휴", null);

        // when
        List<PlaceDays> result = closedDays.check(List.of("2", "1", "2"), ONE_NIGHT);

        // then
        assertThat(result).extracting(PlaceDays::contentId).containsExactly("2", "1");
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "매주 월요일 및 공휴일 다음날",
            "매주 월요일, 공휴일 익일",
            "매주 월요일 (동절기 휴장)",
            "매주 월요일, 12월~2월",
            "연중무휴 (기상악화 시 휴장)",
            "매주 월요일 공휴일인 경우 다음날",
            "매주 수요일 (월요일 휴무)",
            "월·화요일 휴무",
            "1,3주 화요일, 매주 월요일",
            "설날 당일, 연중무휴",
            "매주 월요일 (공휴일인 경우 정상운영) / 공휴일인 경우 다음날"
    })
    @DisplayName("다 이해하지 못한 휴무일은 쉬는 날이 아니어도 UNKNOWN이다.")
    void check_notFullyUnderstood_unknown(String restDate) {
        // given
        place("1", ContentCategory.CULTURE, restDate, null);

        // when
        PlaceDays result = checkOne(new TripPeriod(MONDAY.plusDays(3), 0));

        // then
        assertThat(result.status()).isEqualTo(Status.UNKNOWN);
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "매주 월요일",
            "월요일 휴무",
            "매주 월요일, 화요일",
            "매주 월·화",
            "월~화 휴관",
            "매주 월요일 (공휴일인 경우 다음날)",
            "매주 월요일(단, 공휴일인 경우 정상운영)",
            "매주 월요일, 1월 1일, 설날·추석 당일",
            "매주 월요일, 신정, 설·추석 연휴",
            "매년 1월 1일 및 매주 월요일 정기휴무",
            "연중무휴",
            "없음"
    })
    @DisplayName("다 이해한 휴무일은 쉬는 날이 아니면 OPEN이다.")
    void check_fullyUnderstood_open(String restDate) {
        // given
        place("1", ContentCategory.CULTURE, restDate, null);

        // when
        PlaceDays result = checkOne(new TripPeriod(MONDAY.plusDays(2), 0));

        // then
        assertThat(result.status()).isEqualTo(Status.OPEN);
    }

    @Test
    @DisplayName("파서가 읽은 월 범위는 그 기간에 닫고 다른 달에는 연다.")
    void check_monthRange_readByParser() {
        // given
        place("1", ContentCategory.NATURE, "매주 월요일 / 12월~2월 휴장", null);

        // when
        PlaceDays winter = checkOne(ONE_NIGHT);
        PlaceDays spring = checkOne(new TripPeriod(LocalDate.of(2027, 3, 2), 0));

        // then
        assertThat(winter.status()).isEqualTo(Status.ALL_CLOSED);
        assertThat(spring.status()).isEqualTo(Status.OPEN);
    }

    @Test
    @DisplayName("명절 날짜 표에 없는 해는 UNKNOWN이다.")
    void check_lunarHolidayBeyondTable_unknown() {
        // given
        place("1", ContentCategory.CULTURE, "설날 당일", null);

        // when
        PlaceDays result = checkOne(new TripPeriod(LocalDate.of(2041, 3, 5), 0));

        // then
        assertThat(result.status()).isEqualTo(Status.UNKNOWN);
    }

    @ParameterizedTest
    @ValueSource(strings = {"상시개방 (야간 출입 불가)", "상시개방(12월~2월 출입제한)", "24시간 전 문의"})
    @DisplayName("이용 시간에 모르는 말이 있으면 늘 연다고 보지 않는다.")
    void check_alwaysOpenWithUnknownWords_unknown(String useTime) {
        // given
        place("1", ContentCategory.NATURE, null, useTime);

        // when
        PlaceDays result = checkOne(ONE_NIGHT);

        // then
        assertThat(result.status()).isEqualTo(Status.UNKNOWN);
    }

    @ParameterizedTest
    @ValueSource(strings = {", 화요일", " 및 화", "·설날", ", 설날", "/공휴일이면 다음 ", "(단, 공휴일인 경우 ", " "})
    @DisplayName("휴무일을 읽는 정규식은 원문이 아주 길어도 스택이 넘치거나 오래 걸리지 않는다.")
    void restDatePatterns_veryLongText_finish(String part) {
        // given: 파서를 거치면 파서의 한계에 먼저 걸리므로 정규식만 본다.
        String text = "매주 월요일" + part.repeat(50_000) + ", 설날" + part.repeat(50_000) + "끝";

        // when & then
        assertTimeoutPreemptively(Duration.ofSeconds(5), () -> {
            assertThat(DamiClosedDays.HOLIDAY_CLAUSE.matcher(text).replaceAll("")).endsWith("끝");
            assertThat(DamiClosedDays.CLOSING_DAYS.matcher(text).replaceAll("")).endsWith("끝");
        });
    }

    private PlaceDays checkOne(TripPeriod period) {
        return closedDays.check(List.of("1"), period).getFirst();
    }

    private void festival(String startDate, String endDate, String restDate) {
        place("1", ContentCategory.FESTIVAL, restDate, null);
        details.getLast().updateEventPeriod(startDate, endDate);
    }

    private void place(String id, ContentCategory category, String restDate, String useTime) {
        TravelContent content = content(id, category);
        ContentDetail detail = ContentDetail.builder().restDate(restDate).useTime(useTime).build();
        content.assignDetail(detail);
        // @MapsId 값은 저장할 때 채워지므로 테스트에서는 직접 넣는다.
        ReflectionTestUtils.setField(detail, "sourceContentId", id);
        contents.add(content);
        details.add(detail);
    }

    private static TravelContent content(String id, ContentCategory category) {
        return TravelContent.builder()
                .sourceContentId(id).title("장소" + id).region(Region.HADONG).category(category).build();
    }
}
