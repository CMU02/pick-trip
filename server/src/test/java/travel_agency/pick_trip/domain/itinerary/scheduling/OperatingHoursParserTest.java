package travel_agency.pick_trip.domain.itinerary.scheduling;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.params.provider.NullAndEmptySource;
import org.junit.jupiter.params.provider.ValueSource;

import java.time.DayOfWeek;
import java.time.Duration;
import java.time.LocalDate;
import java.time.MonthDay;
import java.time.temporal.TemporalAdjusters;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.junit.jupiter.api.Assertions.assertTimeoutPreemptively;

class OperatingHoursParserTest {

    /** 느린 CI 에서도 흔들리지 않게 넉넉히 둔다. 선형이면 1초 안에 끝난다. */
    private static final Duration TIME_LIMIT = Duration.ofSeconds(10);

    /** 특일 정보 API 가 준 2027년 공휴일. */
    private static final Set<LocalDate> HOLIDAYS_2027 = Stream.of(
                    "01-01", "02-06", "02-07", "02-08", "02-09", "03-01", "05-01", "05-03", "05-05", "05-13", "06-06",
                    "07-17", "07-19", "08-15", "08-16", "09-14", "09-15", "09-16", "10-03", "10-04", "10-09", "10-11",
                    "12-25", "12-27")
            .map(date -> LocalDate.parse("2027-" + date))
            .collect(Collectors.toSet());

    static Stream<Arguments> timeRangeCases() {
        return Stream.of(
                Arguments.of("09:00~18:00", 540, 1080),
                Arguments.of("09:00 ~ 18:00", 540, 1080),
                Arguments.of("09:00-18:00", 540, 1080),
                Arguments.of("09:00 - 18:00", 540, 1080),
                Arguments.of("09:00～18:00", 540, 1080),
                Arguments.of("9:00~18:00", 540, 1080),
                Arguments.of("09시~18시", 540, 1080),
                Arguments.of("9시 ~ 18시", 540, 1080),
                Arguments.of("매일 09:00~18:00", 540, 1080),
                Arguments.of("매일 09:30~17:45", 570, 1065),
                // 동·하절기 구분은 범위 밖이므로 첫 매칭만 사용한다.
                Arguments.of("하절기 09:00~18:00 / 동절기 09:00~17:00", 540, 1080),
                Arguments.of("<b>이용시간</b> : 09:00~18:00", 540, 1080),
                Arguments.of("<p>운영시간<br/>10:00 ~ 19:00</p>", 600, 1140)
        );
    }

    @ParameterizedTest(name = "[{index}] {0}")
    @MethodSource("timeRangeCases")
    @DisplayName("다양한 표기의 운영 시간 문자열에서 개장·폐장 시각을 분 단위로 추출한다.")
    void extractOpenAndCloseMinutes(String useTime, int expectedOpen, int expectedClose) {
        // given & when
        OperatingHours hours = parse(useTime, null);

        // then
        assertThat(hours.hasHours()).isTrue();
        assertThat(hours.openMinuteOfDay()).isEqualTo(expectedOpen);
        assertThat(hours.closeMinuteOfDay()).isEqualTo(expectedClose);
        assertThat(hours.parsed()).isTrue();
    }

    @ParameterizedTest
    @ValueSource(strings = {"상시개방", "24시간", "24시간 개방", "연중무휴", "제한없음", "제한 없음"})
    @DisplayName("시각 제약이 없다는 표현은 인식하되 개장·폐장 시각은 남기지 않는다.")
    void recognizeAlwaysOpenWithoutHours(String useTime) {
        // given & when
        OperatingHours hours = parse(useTime, null);

        // then
        assertThat(hours.parsed()).isTrue();
        assertThat(hours.hasHours()).isFalse();
        assertThat(hours.closedDays()).isEmpty();
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "25:00~26:00",   // 시가 23을 넘어 무효
            "09:70~18:00",   // 분이 59를 넘어 무효
            "22:00~02:00",   // 자정을 넘기는 야간 운영은 범위 밖
            "18:00~09:00",   // 개장이 폐장보다 늦어 무효
            "09:00~09:00",   // 폭이 0이라 무효
            "9~18",          // 시·분 구분자가 없어 시간으로 단정할 수 없음
            "문의 요망"
    })
    @DisplayName("무효하거나 해석할 수 없는 운영 시간은 시각을 남기지 않는다.")
    void ignoreInvalidTimeRange(String useTime) {
        // given & when
        OperatingHours hours = parse(useTime, null);

        // then
        assertThat(hours.hasHours()).isFalse();
        assertThat(hours.openMinuteOfDay()).isNull();
        assertThat(hours.closeMinuteOfDay()).isNull();
    }

    static Stream<Arguments> closedDayCases() {
        return Stream.of(
                Arguments.of("매주 월요일", Set.of(DayOfWeek.MONDAY)),
                Arguments.of("월요일 휴무", Set.of(DayOfWeek.MONDAY)),
                Arguments.of("매주 월", Set.of(DayOfWeek.MONDAY)),
                Arguments.of("월요일", Set.of(DayOfWeek.MONDAY)),
                Arguments.of("매주 월요일, 화요일", Set.of(DayOfWeek.MONDAY, DayOfWeek.TUESDAY)),
                Arguments.of("매주 월/화", Set.of(DayOfWeek.MONDAY, DayOfWeek.TUESDAY)),
                Arguments.of("<b>휴무일</b> : 매주 화요일", Set.of(DayOfWeek.TUESDAY)),
                Arguments.of("매주 일요일 휴관", Set.of(DayOfWeek.SUNDAY)),
                Arguments.of("수요일, 목요일 휴무", Set.of(DayOfWeek.WEDNESDAY, DayOfWeek.THURSDAY))
        );
    }

    @ParameterizedTest(name = "[{index}] {0}")
    @MethodSource("closedDayCases")
    @DisplayName("매주 단위로 확정된 휴무 요일을 추출한다.")
    void extractWeeklyClosedDays(String restDate, Set<DayOfWeek> expected) {
        // given & when
        OperatingHours hours = parse(null, restDate);

        // then
        assertThat(hours.closedDays()).isEqualTo(expected);
        assertThat(hours.parsed()).isTrue();
        LocalDate anyDate = LocalDate.of(2026, 3, 2);
        expected.forEach(day ->
                assertThat(hours.isClosedOn(anyDate.with(TemporalAdjusters.nextOrSame(day)))).isTrue());
    }

    @ParameterizedTest
    @ValueSource(strings = {"연중무휴", "없음", "휴무일 없음", "-"})
    @DisplayName("휴무일이 없다는 표현은 인식하되 휴무 요일은 비운다.")
    void recognizeNoRestDay(String restDate) {
        // given & when
        OperatingHours hours = parse(null, restDate);

        // then
        assertThat(hours.parsed()).isTrue();
        assertThat(hours.closedDays()).isEmpty();
    }

    @ParameterizedTest
    @ValueSource(strings = {"매월 첫째주 월요일", "매월 마지막 주 화요일", "격주 수요일 휴무", "홀수 주 목요일"})
    @DisplayName("월간·격주 휴무 규칙은 매주로 환원할 수 없어 파싱하지 않는다.")
    void ignoreNonWeeklyRestRule(String restDate) {
        // given & when
        OperatingHours hours = parse(null, restDate);

        // then
        assertThat(hours.closedDays()).isEmpty();
        assertThat(hours.parsed()).isFalse();
    }

    @ParameterizedTest
    @NullAndEmptySource
    @ValueSource(strings = {"   ", "ㅁㄴㅇㄹ", "!@#$%^&*()", "<<<>>>", "정보 없음"})
    @DisplayName("null·빈 문자열·의미 없는 문자열은 예외 없이 미상으로 처리한다.")
    void returnUnknownForUnparsableInput(String raw) {
        // given & when
        OperatingHours hours = parse(raw, raw);

        // then
        assertThat(hours.parsed()).isFalse();
        assertThat(hours.hasHours()).isFalse();
        assertThat(hours.closedDays()).isEmpty();
    }

    @Test
    @DisplayName("어떤 입력에도 예외를 던지지 않는다.")
    void neverThrow() {
        // given
        String[] inputs = {null, "", "ㅁㄴㅇㄹ", "99:99~99:99", "<b", "매주 ", "\0"};

        // when & then
        for (String useTime : inputs) {
            for (String restDate : inputs) {
                assertThatCode(() -> parse(useTime, restDate)).doesNotThrowAnyException();
            }
        }
    }

    @Test
    @DisplayName("운영 시간과 휴무 요일을 동시에 파싱한다.")
    void parseHoursAndClosedDaysTogether() {
        // given
        String useTime = "<b>이용시간</b> : 09:00~18:00";
        String restDate = "매주 월요일";

        // when
        OperatingHours hours = parse(useTime, restDate);

        // then
        assertThat(hours.openMinuteOfDay()).isEqualTo(540);
        assertThat(hours.closeMinuteOfDay()).isEqualTo(1080);
        assertThat(hours.closedDays()).containsExactly(DayOfWeek.MONDAY);
        assertThat(hours.parsed()).isTrue();
    }

    @Test
    @DisplayName("휴무 요일 집합은 외부에서 변경할 수 없다.")
    void closedDaysAreImmutable() {
        // given
        OperatingHours hours = parse(null, "매주 월요일");

        // when
        Runnable action = () -> hours.closedDays().add(DayOfWeek.SUNDAY);

        // then
        assertThatThrownBy(action::run).isInstanceOf(UnsupportedOperationException.class);
    }

    @Test
    @DisplayName("unknown 은 시각·휴무 정보가 모두 비어 있다.")
    void unknownHasNothing() {
        // given & when
        OperatingHours unknown = OperatingHours.unknown();

        // then
        assertThat(unknown.hasHours()).isFalse();
        assertThat(unknown.closedDays()).isEmpty();
        assertThat(unknown.parsed()).isFalse();
        assertThat(unknown.isClosedOn(null)).isFalse();
    }

    // --- 회귀: 영업일·예외조항을 휴무로 오판하던 버그 (적대적 검증 BUG-1) ---

    static Stream<Arguments> falsePositiveClosedDayCases() {
        return Stream.of(
                Arguments.of("매주 월요일 휴관 (월요일이 공휴일인 경우 그 다음 화요일 휴관)", Set.of(DayOfWeek.MONDAY)),
                Arguments.of("매주 월요일 (단, 월요일이 공휴일이면 익일 화요일 휴무)", Set.of(DayOfWeek.MONDAY)),
                Arguments.of("매주 월요일 휴무 * 화요일~일요일 정상 운영", Set.of(DayOfWeek.MONDAY)),
                Arguments.of("화요일 ~ 일요일 09:00-18:00 운영, 월요일 휴관", Set.of(DayOfWeek.MONDAY)),
                Arguments.of("일요일 휴무, 월요일 정상운영", Set.of(DayOfWeek.SUNDAY)),
                Arguments.of("매주 월요일 휴무, 매월 첫째주 화요일 휴무", Set.of(DayOfWeek.MONDAY))
        );
    }

    @ParameterizedTest(name = "[{index}] {0}")
    @MethodSource("falsePositiveClosedDayCases")
    @DisplayName("예외 조항과 영업일 나열에 적힌 요일은 휴무로 잡지 않는다.")
    void ignoreDaysFromExceptionAndOpenDayClauses(String restDate, Set<DayOfWeek> expected) {
        // given & when
        OperatingHours hours = parse(null, restDate);

        // then
        assertThat(hours.closedDays()).isEqualTo(expected);
    }

    @Test
    @DisplayName("휴게시간이 운영시간보다 앞에 적혀도 운영시간을 개장~폐장으로 읽는다.")
    void skipBreakTimeWhenParsingOperatingHours() {
        // given
        String useTime = "휴게시간 12:00~13:00 / 운영 09:00~18:00";

        // when
        OperatingHours hours = parse(useTime, null);

        // then
        assertThat(hours.openMinuteOfDay()).isEqualTo(9 * 60);
        assertThat(hours.closeMinuteOfDay()).isEqualTo(18 * 60);
    }

    @Test
    @DisplayName("휴게시간만 적혀 있으면 운영시각을 미상으로 둔다.")
    void unknownHoursWhenOnlyBreakTimeGiven() {
        // given & when
        OperatingHours hours = parse("휴게시간 12:00~13:00", null);

        // then
        assertThat(hours.openMinuteOfDay()).isNull();
        assertThat(hours.closeMinuteOfDay()).isNull();
    }

    // --- 회귀: 실데이터 커버리지 점검(#59)에서 찾은 결함 ---

    @ParameterizedTest(name = "[{index}] {0}")
    @ValueSource(strings = {"06:00~20:00", "06:00∼20:00", "06:00〜20:00", "06:00～20:00", "06:00-20:00"})
    @DisplayName("물결·붙임표 변형이 섞여도 같은 운영시간으로 읽는다.")
    void acceptAllDashVariantsInTimeRange(String useTime) {
        // given & when
        OperatingHours hours = parse(useTime, null);

        // then
        assertThat(hours.openMinuteOfDay()).isEqualTo(6 * 60);
        assertThat(hours.closeMinuteOfDay()).isEqualTo(20 * 60);
    }

    @ParameterizedTest(name = "[{index}] {0}")
    @ValueSource(strings = {
            "매달 2, 4주째 일요일",
            "매월 첫번째·세번째·다섯번째 일요일 / 매월 두번째·네번째 월요일",
            "다섯번째 일요일",
            "매월 다섯번째 일요일",
            "매월 둘째 주, 넷째 주 월요일",
            "격주 화요일"
    })
    @DisplayName("매주로 환원할 수 없는 격주·월간 휴무 규칙은 요일로 확정하지 않는다.")
    void doNotResolveNonWeeklyClosingRules(String restDate) {
        // given & when
        OperatingHours hours = parse(null, restDate);

        // then
        assertThat(hours.closedDays()).isEmpty();
    }

    static Stream<Arguments> closedDayRangeCases() {
        return Stream.of(
                Arguments.of("매주 화요일~수요일 / 설·추석",
                        Set.of(DayOfWeek.TUESDAY, DayOfWeek.WEDNESDAY)),
                Arguments.of("매주 월요일~목요일",
                        Set.of(DayOfWeek.MONDAY, DayOfWeek.TUESDAY, DayOfWeek.WEDNESDAY, DayOfWeek.THURSDAY)),
                Arguments.of("매주 토요일~일요일",
                        Set.of(DayOfWeek.SATURDAY, DayOfWeek.SUNDAY)),
                // 주말을 가로지르는 범위도 한 바퀴 돌아 읽는다.
                Arguments.of("토요일~월요일 휴무",
                        Set.of(DayOfWeek.SATURDAY, DayOfWeek.SUNDAY, DayOfWeek.MONDAY))
        );
    }

    @ParameterizedTest(name = "[{index}] {0}")
    @MethodSource("closedDayRangeCases")
    @DisplayName("영업 표현이 없는 요일 범위는 휴무 범위로 펼쳐 읽는다.")
    void expandDayRangeAsClosedDays(String restDate, Set<DayOfWeek> expected) {
        // given & when
        OperatingHours hours = parse(null, restDate);

        // then
        assertThat(hours.closedDays()).isEqualTo(expected);
    }

    @ParameterizedTest(name = "[{index}] {0}")
    @ValueSource(strings = {
            "화요일~일요일 정상 운영, 월요일 휴관",
            "매주 월요일 휴무 * 화요일~일요일 정상 운영"
    })
    @DisplayName("영업일 나열에 쓰인 요일 범위는 휴무로 읽지 않는다.")
    void doNotExpandDayRangeThatDescribesOpenDays(String restDate) {
        // given & when
        OperatingHours hours = parse(null, restDate);

        // then
        assertThat(hours.closedDays()).containsExactly(DayOfWeek.MONDAY);
    }

    @Test
    @DisplayName("준비시간이 운영시간보다 앞에 적혀도 운영시간을 읽는다.")
    void skipPreparationTimeWhenParsingOperatingHours() {
        // given: 실제 TourAPI opentimefood 원문 형태
        String useTime = "- 준비시간 15:00~15:30<br>- 11:30~18:00";

        // when
        OperatingHours hours = parse(useTime, null);

        // then
        assertThat(hours.openMinuteOfDay()).isEqualTo(11 * 60 + 30);
        assertThat(hours.closeMinuteOfDay()).isEqualTo(18 * 60);
    }

    // --- 날짜로 적힌 휴무일 (#303). 2027 년 설은 2월 7일, 추석은 9월 15일이다. ---

    private static final List<String> NEW_YEAR_AND_HOLIDAYS = List.of("01-01", "02-07", "09-15");
    private static final List<String> HOLIDAYS = List.of("02-07", "09-15");
    private static final List<String> LONG_HOLIDAYS =
            List.of("02-06", "02-07", "02-08", "09-14", "09-15", "09-16");

    static Stream<Arguments> realClosedDateCases() {
        Set<DayOfWeek> none = Set.of();
        Set<DayOfWeek> monday = Set.of(DayOfWeek.MONDAY);
        Set<DayOfWeek> mondayTuesday = Set.of(DayOfWeek.MONDAY, DayOfWeek.TUESDAY);
        return Stream.of(
                Arguments.of("명절", none, HOLIDAYS),
                Arguments.of("명절 당일", none, HOLIDAYS),
                Arguments.of("명절연휴(전화문의)", none, LONG_HOLIDAYS),
                Arguments.of("설·추석 연휴", none, LONG_HOLIDAYS),
                Arguments.of("설·석 연휴", none, LONG_HOLIDAYS),
                Arguments.of("설·추석 당일 및 익일", none, List.of("02-07", "02-08", "09-15", "09-16")),
                Arguments.of("매주 화요일 / 설·추석 전날·당일", Set.of(DayOfWeek.TUESDAY),
                        List.of("02-06", "02-07", "09-14", "09-15")),
                Arguments.of("매주 월요일~화요일 / 설·추석", mondayTuesday, HOLIDAYS),
                Arguments.of("- 매주 월요일~화요일 / 설·추석 당일- 센터 비정기 휴관일 (자세한 사항은 홈페이지 참고)",
                        mondayTuesday, HOLIDAYS),
                Arguments.of("매주 월요일 / 화요일 / 1월 1일", mondayTuesday, List.of("01-01")),
                Arguments.of("매주 일요일 / 1월 1일 / 설·추석 당일", Set.of(DayOfWeek.SUNDAY), NEW_YEAR_AND_HOLIDAYS),
                Arguments.of("매주 월요일 / 1월 1일 / 설·추석 당일", monday, NEW_YEAR_AND_HOLIDAYS),
                Arguments.of("매주 월요일 / 1월 1일 / 설날, 추석 당일", monday, NEW_YEAR_AND_HOLIDAYS),
                Arguments.of("매주 월요일 / 1월 1일 / 설날 및 추석 당일", monday, NEW_YEAR_AND_HOLIDAYS),
                Arguments.of("매주 월요일 / 1월 1일 / 설·추석 당일 / 예천군수가 정하는 날", monday, NEW_YEAR_AND_HOLIDAYS),
                Arguments.of("매주 월요일 / 1월 1일 / 설·추석 당일※ 기상 특보 발효 시 프로그램 취소",
                        monday, NEW_YEAR_AND_HOLIDAYS)
        );
    }

    static Stream<Arguments> closedDateNotationCases() {
        Set<DayOfWeek> none = Set.of();
        return Stream.of(
                Arguments.of("신정, 설날 당일, 추석 당일 휴관", none, NEW_YEAR_AND_HOLIDAYS),
                Arguments.of("1월 1일(신정), 설(구정)·추석 연휴 휴무", none,
                        Stream.concat(Stream.of("01-01"), LONG_HOLIDAYS.stream()).toList()),
                Arguments.of("매주 월요일, 1월 1일, 설날·추석 당일", Set.of(DayOfWeek.MONDAY), NEW_YEAR_AND_HOLIDAYS),
                Arguments.of("추석 다음날", none, List.of("09-16")),
                // 연중무휴와 함께 적힌 날짜는 휴무라고 분명히 밝혔을 때만 휴무다.
                Arguments.of("연중무휴 (설·추석 당일 휴무)", none, HOLIDAYS),
                Arguments.of("연중무휴, 설·추석 당일 휴무", none, HOLIDAYS),
                Arguments.of("설·추석 당일 제외 연중무휴", none, HOLIDAYS),
                Arguments.of("연중무휴 (단, 설·추석 당일 제외)", none, HOLIDAYS),
                // 예외로 언급된 날짜만 빠지고 나머지는 남는다.
                Arguments.of("1월 1일 / 5월 1일 / 설·추석 당일 (단, 5월 1일 제외)", none, NEW_YEAR_AND_HOLIDAYS),
                Arguments.of("1월 1일 / 설·추석 당일 (단, 추석은 정상운영)", none, List.of("01-01")),
                Arguments.of("1월 1일 / 설·추석 연휴 (당일 정상영업)", none, List.of("01-01")),
                Arguments.of("1월 1일, 설·추석 당일 (자세한 사항은 홈페이지 참고)", none, NEW_YEAR_AND_HOLIDAYS),
                Arguments.of("설/추석 전날", none, List.of("02-06", "09-14")),
                Arguments.of("1월 1일 쉬는 날", none, List.of("01-01"))
        );
    }

    @ParameterizedTest(name = "[{index}] {0}")
    @MethodSource({"realClosedDateCases", "closedDateNotationCases"})
    @DisplayName("날짜로 적힌 휴무일을 요일 휴무와 함께 읽는다.")
    void readClosedDates(String restDate, Set<DayOfWeek> expectedDays, List<String> expectedDates) {
        // given & when
        OperatingHours hours = parse(null, restDate);

        // then
        assertThat(hours.parsed()).isTrue();
        assertThat(hours.closedDays()).isEqualTo(expectedDays);
        assertThat(closedDatesIn2027(hours)).isEqualTo(expectedDates);
    }

    @ParameterizedTest(name = "[{index}] {0}")
    @ValueSource(strings = {
            // 실데이터
            "연중무휴",
            "매월 첫째 월요일※ 휴관일이 공휴일 당일 또는 법정공휴일 전날인경우 다음날 평일 휴무",
            "연중무휴 (단, 기상악화 혹은 정기정검시 휴장)",
            "연중무휴※ 산불 예방 기간과 기상 여건에 따라 통제 가능함으로 전화 문의 요망",
            // 영업·예외 서술
            "1월 1일, 설·추석 정상운영",
            "매주 월요일 (단, 5월 1일 제외)",
            "연중무휴 (설·추석 포함)",
            "설·추석 무휴",
            "설·추석 당일 휴무 없음",
            "공휴일 휴무 (단, 설날 제외)",
            "연중무휴 (공휴일 휴무, 설날 제외)",
            "7~8월 무휴",
            "4월~10월 개방",
            "4월~10월 운영",
            // 뜻을 확정할 수 없는 날짜
            "설·추석 연휴 다음날",
            "음력 1월 1일",
            "2월 30일",
            "13월 1일",
            "1월 1일 오전 휴관",
            "설날 대체공휴일 휴무",
            "명절 대체휴무",
            "석가탄신일",
            "설·석가탄신일",
            "시설 점검일",
            // 요일이 섞이면 그 기간 내내 쉰다는 뜻이 아니다.
            "12월~2월 매주 월요일 휴관",
            "매주 월요일 (11월~3월 휴관)",
            "매주 월요일 휴관 (11월~3월)",
            "12월~2월 오후 휴관",
            // 괄호 안팎의 말이 날짜의 뜻을 뒤집거나 좁힌다.
            "1월 1일(정상운영)",
            "1월 1일(오전 휴관)",
            "1월 1일(당일 정상운영)",
            "1월 1일(정상운영, 전화문의)",
            "설·추석(운영 여부 홈페이지 참고)",
            "1월 1일(음력)",
            "설·추석(무휴)",
            "설날(대체공휴일 휴무)",
            "정상운영 (1월 1일, 설·추석 당일)",
            "휴무 없음 (설·추석 당일)",
            "오전 휴관 (1월 1일)",
            // 휴무 기간에서 뺀 날짜는 연중무휴가 함께 적혀 있어도 휴무가 아니다.
            "연중무휴 / 설·추석 연휴 휴무, 단, 추석 당일 제외",
            "11월~3월 휴관 / 단, 12월~2월 정상운영",
            "11월~3월 휴관 / 단, 1~2월 정상운영",
            "12월~3월 휴장 / 단, 1월 1일~3일 정상운영"
    })
    @DisplayName("영업·예외 서술이나 뜻을 확정할 수 없는 날짜는 휴무일로 읽지 않는다.")
    void doNotReadUncertainDatesAsClosed(String restDate) {
        // given & when
        OperatingHours hours = parse(null, restDate);

        // then
        assertThat(closedDatesIn2027(hours)).isEmpty();
    }

    @ParameterizedTest(name = "[{index}] {0}")
    @ValueSource(strings = {"2월 30일", "13월 1일"})
    @DisplayName("없는 날짜가 섞여 있어도 함께 적힌 휴무 요일은 읽는다.")
    void keepClosedDaysWhenDateIsInvalid(String invalidDate) {
        // given & when
        OperatingHours hours = parse(null, "매주 월요일 / " + invalidDate);

        // then
        assertThat(hours.closedDays()).containsExactly(DayOfWeek.MONDAY);
    }

    @ParameterizedTest(name = "[{index}] {0}")
    @ValueSource(strings = {"매년 12월~3월 휴장", "12~3월 휴장", "12월~3월 (겨울 휴관)", "동절기 휴장(12월~3월)"})
    @DisplayName("연말을 넘는 월 범위 휴장은 첫 달 1일부터 마지막 달 말일까지 휴무다.")
    void readMonthRangeAcrossYearEnd(String restDate) {
        // given & when
        OperatingHours hours = parse(null, restDate);

        // then
        assertThat(hours.isClosedOn(LocalDate.of(2026, 11, 30))).isFalse();
        assertThat(hours.isClosedOn(LocalDate.of(2026, 12, 1))).isTrue();
        assertThat(hours.isClosedOn(LocalDate.of(2027, 1, 15))).isTrue();
        assertThat(hours.isClosedOn(LocalDate.of(2028, 2, 29))).isTrue();
        assertThat(hours.isClosedOn(LocalDate.of(2027, 3, 31))).isTrue();
        assertThat(hours.isClosedOn(LocalDate.of(2027, 4, 1))).isFalse();
    }

    @Test
    @DisplayName("휴장 기간에서 뺀 날짜는 그날만 영업일로 본다.")
    void excludeDateFromMonthRange() {
        // given & when
        OperatingHours hours = parse(null, "연중무휴 / 12월~3월 휴장 / 단, 1월 1일 제외");

        // then
        assertThat(hours.isClosedOn(LocalDate.of(2027, 1, 1))).isFalse();
        assertThat(hours.isClosedOn(LocalDate.of(2027, 1, 2))).isTrue();
    }

    @Test
    @DisplayName("한 해 안의 월 범위 휴장은 그 사이 달만 휴무다.")
    void readMonthRangeWithinYear() {
        // given & when
        OperatingHours hours = parse(null, "7월~8월 휴관");

        // then
        assertThat(closedDatesIn2027(hours)).hasSize(62).startsWith("07-01").endsWith("08-31");
    }

    @ParameterizedTest(name = "[{index}] {0}")
    @ValueSource(strings = {
            "3~8월 매주 화요일", "3월~8월 매주 화요일, 수요일 휴무", "매주 화요일 (3~8월)", "매주 화요일 (7~8월 무휴)"
    })
    @DisplayName("일부 달에만 적용되는 요일 휴무는 1년 내내 휴무로 읽지 않는다.")
    void ignoreWeekdaysLimitedToSomeMonths(String restDate) {
        // given & when
        OperatingHours hours = parse(null, restDate);

        // then
        assertThat(hours.closedDays()).isEmpty();
        assertThat(closedDatesIn2027(hours)).isEmpty();
    }

    @ParameterizedTest(name = "[{index}] {0}")
    @ValueSource(strings = {
            "매주 월요일 (12~3월 휴관)", "매주 월요일 (3~8월 화요일)", "매주 월요일, 12월~3월 휴장", "매주 월요일, 1월 1~3일"
    })
    @DisplayName("다른 조건에 달이 적혀 있어도 매주 쉬는 요일은 그대로 읽는다.")
    void keepWeeklyClosingBesideSeasonalRule(String restDate) {
        // given & when
        OperatingHours hours = parse(null, restDate);

        // then
        assertThat(hours.closedDays()).containsExactly(DayOfWeek.MONDAY);
    }

    @Test
    @DisplayName("명절 날짜 표에 없는 해는 제약 없음으로 둔다.")
    void noHolidayConstraintOutsideTable() {
        // given & when
        OperatingHours hours = parse(null, "1월 1일 / 설·추석 연휴");

        // then
        assertThat(hours.isClosedOn(LocalDate.of(2040, 2, 12))).isTrue();
        assertThat(LocalDate.of(2041, 1, 2).datesUntil(LocalDate.of(2042, 1, 1)))
                .noneMatch(hours::isClosedOn);
    }

    // --- 공휴일 휴무 (#307) ---

    static Stream<Arguments> publicHolidayCases() {
        Set<DayOfWeek> none = Set.of();
        Set<DayOfWeek> monday = Set.of(DayOfWeek.MONDAY);
        Set<DayOfWeek> weekend = Set.of(DayOfWeek.SATURDAY, DayOfWeek.SUNDAY);
        List<String> all = holidaysExcept();
        return Stream.of(
                // 실데이터
                Arguments.of("일요일, 공휴일", Set.of(DayOfWeek.SUNDAY), all),
                Arguments.of("주말 / 공휴일", weekend, all),
                Arguments.of("매주 월요일 / 법정공휴일", monday, all),
                Arguments.of("매주 월요일~화요일 / 설·추석 연휴 / 기타 법정 공휴일",
                        Set.of(DayOfWeek.MONDAY, DayOfWeek.TUESDAY), all),
                Arguments.of("매주 월요일 / 1월 1일 / 설·추석 / 공휴일 (단, 삼일절, 현충일, 광복절 제외)",
                        monday, holidaysExcept("03-01", "06-06", "08-15")),
                // 표기 변형
                Arguments.of("공휴일 휴무", none, all),
                Arguments.of("공휴일 (전화문의)", none, all),
                Arguments.of("공휴일 제외 연중무휴", none, all),
                Arguments.of("공휴일 휴무 / 단, 어린이날 정상운영", none, holidaysExcept("05-05")),
                // 주말은 특정 날짜만 뺄 수 없어 읽지 않는다. 2027년 현충일과 광복절은 일요일이다.
                Arguments.of("주말 / 공휴일 (단, 삼일절, 현충일, 광복절 제외)", none,
                        holidaysExcept("03-01", "06-06", "08-15")),
                Arguments.of("매월 첫째 월요일, 공휴일 휴무", none, all),
                Arguments.of("연중무휴 / 공휴일 휴무", none, all),
                // 괄호가 어느 공휴일인지 좁히면 그날만 쉰다.
                Arguments.of("공휴일(설·추석 당일)", none, HOLIDAYS),
                Arguments.of("법정공휴일(1월 1일, 설날, 추석)", none, NEW_YEAR_AND_HOLIDAYS),
                Arguments.of("12월 25일 휴무 / 단, 크리스마스 이브 정상운영", none, List.of("12-25")),
                Arguments.of("주말 휴무", weekend, List.of()),
                Arguments.of("연중무휴 (주말 휴무)", weekend, List.of()),
                Arguments.of("어린이날, 성탄절 휴무", none, List.of("05-05", "12-25"))
        );
    }

    @ParameterizedTest(name = "[{index}] {0}")
    @MethodSource("publicHolidayCases")
    @DisplayName("공휴일과 주말에 쉰다는 표기를 휴무일로 읽는다.")
    void readPublicHolidaysAndWeekend(String restDate, Set<DayOfWeek> expectedDays, List<String> expectedDates) {
        // given & when
        OperatingHours hours = parse(null, restDate);

        // then
        assertThat(hours.closedDays()).isEqualTo(expectedDays);
        assertThat(closedDatesIn2027(hours)).isEqualTo(expectedDates);
    }

    @ParameterizedTest(name = "[{index}] {0}")
    @ValueSource(strings = {
            "공휴일 정상운영",
            "주말, 공휴일 정상운영",
            "주말·공휴일 정상운영",
            "연중무휴 (주말, 공휴일 포함)",
            "공휴일 다음날 휴관",
            "공휴일 전날",
            "공휴일 오전 휴관",
            "임시공휴일 휴무",
            "공휴일 (대체공휴일 제외)",
            "공휴일 휴무 / 7~8월 무휴",
            "공휴일 휴무 / 단, 공휴일이 토요일인 경우 정상운영",
            "매월 둘째 주말 휴무",
            "격주 주말 휴무",
            "주말 오전 휴관",
            "주말 (7~8월 무휴)",
            "주말 휴무 / 단, 성수기 주말 정상운영",
            "주말 휴무 / 단, 토요일 정상운영",
            "주말 - 정상운영",
            "공휴일 - 정상운영",
            "휴무 없음 / 주말, 공휴일",
            "공휴일 (단, 3·1절, 현충일, 광복절 제외)",
            "공휴일 휴무 / 단, 부처님오신날 정상운영",
            "공휴일 (단, 어린이날, 토·일요일 제외)",
            "공휴일 휴무 (단, 일요일이 겹치면 정상운영)",
            "공휴일 휴무 / 단, 대체공휴일 제외, 홈페이지 참고",
            "주말 휴무 (단, 토요일 제외, 전화문의)",
            "주말 휴무 / 단, 성탄절 정상운영",
            "공휴일 휴무 (어린이날 제외 정상운영)",
            "공휴일 휴무 / 1월 1일 제외 연중무휴",
            "매월 첫째 월요일※ 휴관일이 공휴일 당일 또는 법정공휴일 전날인경우 다음날 평일 휴무"
    })
    @DisplayName("공휴일·주말이 적혀 있어도 그날 쉰다고 확정할 수 없으면 휴무로 읽지 않는다.")
    void doNotReadUncertainHolidayAsClosed(String restDate) {
        // given & when
        OperatingHours hours = parse(null, restDate);

        // then
        assertThat(hours.closedDays()).isEmpty();
        assertThat(closedDatesIn2027(hours)).isEmpty();
    }

    /** 2027년 월요일 공휴일은 2/8, 3/1, 5/3, 7/19, 8/16, 10/4, 10/11, 12/27 이다. */
    private static final List<String> NEXT_DAYS =
            List.of("02-09", "03-02", "05-04", "07-20", "08-17", "10-05", "10-12", "12-28");

    static Stream<Arguments> substituteClosingCases() {
        // 2/9 도 공휴일이라 "다음 평일" 은 2/10 이다.
        List<String> nextWeekdays = Stream.concat(Stream.of("02-10"), NEXT_DAYS.stream().skip(1)).toList();
        return Stream.of(
                // 실데이터
                Arguments.of("매주 월요일 (단, 월요일이 공휴일인 경우 다음날 휴무)", NEXT_DAYS, List.of()),
                Arguments.of("매주 월요일 (단, 월요일이 법정공휴일인 경우 다음날 휴무) / 1월 1일 / 설·추석 당일",
                        NEXT_DAYS, NEW_YEAR_AND_HOLIDAYS),
                Arguments.of("매주 월요일 (단, 월요일이 공휴일인 경우 그 다음날) / 1월 1일 / 설·추석 당일",
                        NEXT_DAYS, NEW_YEAR_AND_HOLIDAYS),
                Arguments.of("매주 월요일 (단, 월요일이 공휴일인 경우는 그 다음날 휴관) / 1월 1일 / 설·추석 당일",
                        NEXT_DAYS, NEW_YEAR_AND_HOLIDAYS),
                Arguments.of("매주 월요일 (단, 월요일이 공휴일인 경우 정상 개관하며, 다음 평일 대체 휴관)"
                                + " / 1월 1일 / 설·추석 당일 / 근로자의 날 / 12월 31일",
                        nextWeekdays, List.of("01-01", "02-07", "05-01", "09-15", "12-31")),
                Arguments.of("매주 월요일 / 설날, 추석 당일  ※ (단, 월요일이 공휴일일 때에는 공휴일 다음의 첫 번째 평일)",
                        nextWeekdays, HOLIDAYS),
                // 표기 변형
                Arguments.of("매주 월요일, 1월 1일 (단, 월요일이 공휴일인 경우 다음날 휴관)", NEXT_DAYS, List.of("01-01")),
                Arguments.of("매주 월요일 휴관, 월요일이 공휴일이면 익일 휴관", NEXT_DAYS, List.of()),
                Arguments.of("매주 월요일 (휴관일이 공휴일인 경우 다음날 휴관)", NEXT_DAYS, List.of()),
                Arguments.of("매주 월요일 (공휴일인 경우 정상운영)", List.of(), List.of())
        );
    }

    @ParameterizedTest(name = "[{index}] {0}")
    @MethodSource("substituteClosingCases")
    @DisplayName("쉬는 요일이 공휴일이면 그날은 열고 대신 쉬는 날을 휴무로 읽는다.")
    void moveWeeklyClosingOffHoliday(String restDate, List<String> substitutes, List<String> otherDates) {
        // given & when
        OperatingHours hours = parse(null, restDate);

        // then
        assertThat(hours.closedDays()).containsExactly(DayOfWeek.MONDAY);
        assertThat(hours.isClosedOn(LocalDate.of(2027, 3, 1))).isFalse();
        assertThat(hours.isClosedOn(LocalDate.of(2027, 3, 8))).isTrue();
        assertThat(closedDatesIn2027(hours))
                .isEqualTo(Stream.concat(substitutes.stream(), otherDates.stream()).sorted().toList());
    }

    @ParameterizedTest(name = "[{index}] {0}")
    @ValueSource(strings = {
            "매주 월요일 (단, 월요일이 공휴일인 경우 휴관)",
            "매주 월요일 (월요일이 공휴일인 경우)",
            "매주 월요일 (단, 월요일이 공휴일인 경우 다음날 오전 휴관)",
            "매주 월요일 (단, 화요일이 공휴일인 경우 다음날 휴관)",
            "매주 월요일 (단, 월요일이 공휴일인 경우 정상운영, 설날은 휴관)"
    })
    @DisplayName("공휴일 조건을 다 풀지 못하면 쉬는 요일을 그대로 둔다.")
    void keepWeeklyClosingWhenHolidayRuleIsUnclear(String restDate) {
        // given & when
        OperatingHours hours = parse(null, restDate);

        // then
        assertThat(hours.isClosedOn(LocalDate.of(2027, 3, 1))).isTrue();
        assertThat(closedDatesIn2027(hours)).isEmpty();
    }

    @Test
    @DisplayName("공휴일인 월요일에 열더라도 날짜로 적힌 휴무일이면 쉰다.")
    void closedDateWinsOverHolidayOpening() {
        // given: 2027-02-08(월)은 설 연휴다.
        String restDate = "매주 월요일 (단, 월요일이 공휴일인 경우 다음날 휴관) / 설·추석 연휴";

        // when
        OperatingHours hours = parse(null, restDate);

        // then: 월요일에 쉬었으므로 다음날까지 쉰다고 보지 않는다.
        assertThat(hours.isClosedOn(LocalDate.of(2027, 2, 8))).isTrue();
        assertThat(hours.isClosedOn(LocalDate.of(2027, 2, 9))).isFalse();
    }

    @Test
    @DisplayName("이틀 연속 쉬는 요일이 모두 공휴일이면 둘 다 연다.")
    void openBothDaysWhenConsecutiveClosingsAreHolidays() {
        // given: 2027-02-08(월), 02-09(화)는 모두 공휴일이다.
        String restDate = "매주 월요일~화요일 (단, 휴관일이 공휴일인 경우 다음날 휴관)";

        // when
        OperatingHours hours = parse(null, restDate);

        // then
        assertThat(hours.isClosedOn(LocalDate.of(2027, 2, 8))).isFalse();
        assertThat(hours.isClosedOn(LocalDate.of(2027, 2, 9))).isFalse();
        assertThat(hours.isClosedOn(LocalDate.of(2027, 2, 10))).isTrue();
    }

    @Test
    @DisplayName("공휴일 자료가 없으면 요일과 설·추석 휴무만으로 판단한다.")
    void fallBackWithoutHolidayData() {
        // given
        String restDate = "매주 월요일 (단, 월요일이 공휴일인 경우 다음날 휴관) / 설·추석 당일 / 공휴일";

        // when
        OperatingHours hours = OperatingHoursParser.parse(null, restDate, Set.of());

        // then
        assertThat(hours.isClosedOn(LocalDate.of(2027, 3, 1))).isTrue();
        assertThat(closedDatesIn2027(hours)).isEqualTo(HOLIDAYS);
        // 다른 해의 공휴일만 있어도 2029년 설날은 날짜 표로 판단한다.
        assertThat(parse(null, restDate).isClosedOn(LocalDate.of(2029, 2, 13))).isTrue();
    }

    // --- 요일을 뺀 휴무와 요일로 적힌 대체 휴무 (#319) ---

    /** 2027년 일요일 공휴일. */
    private static final List<String> SUNDAY_HOLIDAYS = List.of("02-07", "06-06", "08-15", "10-03");

    private static final List<String> MONDAY_HOLIDAYS =
            List.of("02-08", "03-01", "05-03", "07-19", "08-16", "10-04", "10-11", "12-27");

    static Stream<Arguments> excludedWeekdayCases() {
        Set<DayOfWeek> none = Set.of();
        Set<DayOfWeek> sunday = Set.of(DayOfWeek.SUNDAY);
        List<String> all = holidaysExcept();
        List<String> exceptSunday = holidaysExcept(SUNDAY_HOLIDAYS.toArray(String[]::new));
        // 2027년 토요일 공휴일은 2/6, 5/1, 7/17, 10/9, 12/25 이다.
        List<String> exceptWeekend = exceptSunday.stream()
                .filter(date -> !List.of("02-06", "05-01", "07-17", "10-09", "12-25").contains(date))
                .toList();
        return Stream.of(
                // 실데이터
                Arguments.of("매월 둘째, 넷째 월요일 / 일요일을 제외한 관공서의 휴일※ 단, 일요일과 공휴일이 겹치는 경우 휴관",
                        none, all),
                // 단서가 없으면 일요일과 겹친 공휴일은 쉰다고 볼 수 없다.
                Arguments.of("일요일을 제외한 공휴일", none, exceptSunday),
                Arguments.of("일요일을 제외한 관공서의 휴일", none, exceptSunday),
                Arguments.of("일요일 제외 법정공휴일 휴관", none, exceptSunday),
                Arguments.of("관공서의 휴일 (일요일을 제외한 공휴일)", none, exceptSunday),
                // 월요일도 공휴일에서 뺀 요일인지 매주 쉬는 요일인지 갈려 매주 휴무로 읽지 않는다.
                Arguments.of("매주 월요일, 일요일을 제외한 공휴일", none,
                        exceptSunday.stream().filter(date -> !MONDAY_HOLIDAYS.contains(date)).toList()),
                Arguments.of("토·일요일을 제외한 공휴일", none, exceptWeekend),
                Arguments.of("토요일, 일요일을 제외한 공휴일", none, exceptWeekend),
                Arguments.of("월요일~금요일을 제외한 공휴일", none,
                        all.stream().filter(date -> !exceptWeekend.contains(date)).toList()),
                Arguments.of("관공서 휴일", none, all),
                Arguments.of("관공서의 공휴일 휴무", none, all),
                Arguments.of("일요일과 공휴일이 겹치는 경우 휴관", none, SUNDAY_HOLIDAYS),
                Arguments.of("공휴일이 일요일과 겹치면 휴관", none, SUNDAY_HOLIDAYS),
                Arguments.of("일요일과 공휴일이 겹칠 시 휴관", none, SUNDAY_HOLIDAYS),
                Arguments.of("일요일만 제외한 공휴일", none, exceptSunday),
                Arguments.of("일요일만을 제외한 공휴일", none, exceptSunday),
                // 표기 중간에서 줄이 바뀌어도 한 줄로 적은 것과 같다.
                Arguments.of("일요일을\n제외한 공휴일", none, exceptSunday),
                Arguments.of("토요일,\n일요일을 제외한\n공휴일", none, exceptWeekend),
                Arguments.of("일요일과 공휴일이\n겹치는 경우\n휴관", none, SUNDAY_HOLIDAYS),
                // 줄바꿈으로 나눈 다른 휴무는 그대로 따로 읽는다.
                Arguments.of("매주 월요일\n일요일을 제외한 공휴일", Set.of(DayOfWeek.MONDAY), exceptSunday),
                Arguments.of("일요일 정상운영\n월요일 휴관", Set.of(DayOfWeek.MONDAY), List.of()),
                // '제외' 로 끝난 줄은 다음 줄의 공휴일을 꾸미지 않는다. 공휴일에서도 뺀다는 뜻인지 갈려 공휴일은 읽지 않는다.
                Arguments.of("매주 월요일~금요일 휴무\n수요일 제외\n공휴일 휴무",
                        Set.of(DayOfWeek.MONDAY, DayOfWeek.TUESDAY, DayOfWeek.THURSDAY, DayOfWeek.FRIDAY), List.of()),
                // 정상개관으로 끝난 줄의 다음 줄은 대신 쉬는 요일이 아니다.
                Arguments.of("매주 월요일 휴관\n월요일이 공휴일인 경우 정상개관\n수요일 정기휴관",
                        Set.of(DayOfWeek.MONDAY, DayOfWeek.WEDNESDAY), List.of()),
                Arguments.of("매주 월요일 휴관\n월요일이 공휴일인 경우 정상 개관하며\n화요일 휴관",
                        Set.of(DayOfWeek.MONDAY), List.of()),
                // 괄호가 겹친 날로 좁히면 그날만 쉬고, 절이 나뉘면 공휴일 전체에 더해진다.
                Arguments.of("공휴일 (일요일과 공휴일이 겹치는 경우 휴무)", none, SUNDAY_HOLIDAYS),
                Arguments.of("법정공휴일 (토·일요일과 공휴일이 겹칠 시 휴무)", none,
                        all.stream().filter(date -> !exceptWeekend.contains(date)).toList()),
                Arguments.of("공휴일 휴무 / 일요일과 공휴일이 겹치는 경우 휴관", none, all),
                Arguments.of("일요일을 제외한 공휴일 (단, 일요일과 공휴일이 겹치는 경우 휴관)", none, all),
                Arguments.of("월요일이 공휴일인 경우 정상운영, 매주 일요일 휴관", sunday, List.of()),
                // 공휴일에서 뺀 요일이라도 따로 적힌 매주 휴무는 남는다.
                Arguments.of("매주 일요일 / 일요일을 제외한 공휴일", sunday, exceptSunday),
                Arguments.of("매주 일요일 / 일요일을 제외한 임시공휴일", sunday, List.of()),
                Arguments.of("매주 월요일 / 공휴일 제외", Set.of(DayOfWeek.MONDAY), List.of()),
                // 휴무에서 뺀 요일은 쉬는 요일이 아니다.
                Arguments.of("월요일~금요일 휴무, 수요일 제외",
                        Set.of(DayOfWeek.MONDAY, DayOfWeek.TUESDAY, DayOfWeek.THURSDAY, DayOfWeek.FRIDAY), List.of()),
                Arguments.of("매주 월요일 휴무 / 월요일 제외 정상운영", Set.of(DayOfWeek.MONDAY), List.of())
        );
    }

    @ParameterizedTest(name = "[{index}] {0}")
    @MethodSource("excludedWeekdayCases")
    @DisplayName("제외한다고 적힌 요일은 매주 휴무로 읽지 않고, 그 요일을 뺀 공휴일만 휴무로 읽는다.")
    void readClosingsWithExcludedWeekdays(String restDate, Set<DayOfWeek> expectedDays, List<String> expectedDates) {
        // given & when
        OperatingHours hours = parse(null, restDate);

        // then
        assertThat(hours.closedDays()).isEqualTo(expectedDays);
        assertThat(closedDatesIn2027(hours)).isEqualTo(expectedDates);
    }

    @Test
    @DisplayName("일요일을 제외한 관공서의 휴일에 쉬는 곳은 공휴일이 아닌 일요일에 연다.")
    void openOnOrdinarySundayWhenOnlyHolidaysAreClosed() {
        // given
        String restDate = "매월 둘째, 넷째 월요일 / 일요일을 제외한 관공서의 휴일※ 단, 일요일과 공휴일이 겹치는 경우 휴관";

        // when
        OperatingHours hours = parse(null, restDate);

        // then
        assertThat(hours.isClosedOn(LocalDate.of(2027, 3, 7))).isFalse();
        assertThat(hours.isClosedOn(LocalDate.of(2027, 6, 6))).isTrue();
        assertThat(hours.isClosedOn(LocalDate.of(2027, 5, 5))).isTrue();
        assertThat(hours.isClosedOn(LocalDate.of(2027, 3, 8))).isFalse();
    }

    @ParameterizedTest(name = "[{index}] {0}")
    @ValueSource(strings = {
            "일요일 제외 매일 휴무",
            "토요일, 일요일 제외 매일 휴무",
            // 월요일에 쉰다는 뜻으로 보이지만 요일 휴무는 연중무휴와 함께 읽지 않는다.
            "월요일 제외 연중무휴",
            "월요일 제외 정상운영",
            "월요일 제외",
            "일요일을 제외한 휴일",
            "일요일을 제외한 임시공휴일",
            "일요일을 제외한 공휴일 정상운영",
            "토요일, 일요일을 제외한 공휴일 정상운영",
            "일요일을 제외한 공휴일 다음날 휴관",
            "공휴일 (일요일 제외)",
            "관공서의 휴일 정상운영",
            "일요일과 공휴일이 겹치는 경우",
            "일요일과 공휴일이 겹치는 경우 정상운영",
            "일요일과 공휴일이 겹치는 경우 다음날 휴관",
            "매월 첫째 일요일과 공휴일이 겹치는 경우 휴관",
            "매월 둘째·넷째 월요일 / 월요일이 법정공휴일인 경우 화요일 휴관",
            "매월 둘째·넷째 월요일 / 월요일과 공휴일이 겹치는 경우 화요일 휴관",
            "일요일을 제외한 공휴일 / 단, 일요일과 공휴일이 겹치는 경우 오전 휴관"
    })
    @DisplayName("요일을 뺀 표기의 뜻을 다 풀지 못하면 휴무로 읽지 않는다.")
    void doNotReadUncertainExclusionAsClosed(String restDate) {
        // given & when
        OperatingHours hours = parse(null, restDate);

        // then
        assertThat(hours.closedDays()).isEmpty();
        assertThat(closedDatesIn2027(hours)).isEmpty();
    }

    static Stream<Arguments> namedSubstituteCases() {
        return Stream.of(
                // 실데이터
                Arguments.of("매주 월요일 (단, 월요일이 휴일일 시 화요일 휴무)", NEXT_DAYS),
                Arguments.of("매주 월요일 (단, 월요일이 공휴일인 경우 그 다음 화요일 휴관)", NEXT_DAYS),
                Arguments.of("매주 월요일 (휴관일이 공휴일이면 정상운영하고 화요일에 대체휴무)", NEXT_DAYS),
                Arguments.of("매주 월요일 (단, 월요일이 휴일인 경우 다음날 휴무)", NEXT_DAYS),
                // 괄호 없이 적어도 대신 쉬는 화요일은 매주 휴무가 아니다.
                Arguments.of("매주 월요일 ※ 단, 월요일이 휴일일 시 화요일 휴무", NEXT_DAYS),
                Arguments.of("매주 월요일 휴관, 월요일이 공휴일이면 화요일 휴관", NEXT_DAYS),
                Arguments.of("매주 월요일 / 월요일이 법정공휴일인 경우 화요일 휴관", NEXT_DAYS),
                Arguments.of("매주 월요일 / 월요일이 공휴일인 경우\n화요일 휴관", NEXT_DAYS),
                Arguments.of("매주 월요일 (단, 월요일이 공휴일이면 익일 화요일 휴무)", NEXT_DAYS),
                Arguments.of("매주 월요일 (단, 월요일이 공휴일인 경우 다음 화요일 휴관)", NEXT_DAYS),
                Arguments.of("매주 월요일 (단, 월요일이 공휴일인 경우 다음날 화요일 휴관)", NEXT_DAYS),
                Arguments.of("매주 월요일 (단, 월요일이 공휴일인 경우 다음날인 화요일 휴관)", NEXT_DAYS),
                // 공휴일과 겹친다고 적어도 같은 뜻이다.
                Arguments.of("매주 월요일 ※ 단, 월요일과 공휴일이 겹치는 경우 화요일 휴관", NEXT_DAYS),
                Arguments.of("매주 월요일 / 공휴일과 겹치는 경우 화요일 휴관", NEXT_DAYS),
                Arguments.of("매주 월요일 (공휴일이 월요일과 겹칠 시 다음날 휴관)", NEXT_DAYS),
                // 다음날이 아니어도 바로 뒤에 오는 그 요일에 쉰다.
                Arguments.of("매주 월요일 (단, 월요일이 공휴일일 시 수요일 휴무)",
                        List.of("02-10", "03-03", "05-05", "07-21", "08-18", "10-06", "10-13", "12-29"))
        );
    }

    @ParameterizedTest(name = "[{index}] {0}")
    @MethodSource("namedSubstituteCases")
    @DisplayName("쉬는 요일이 공휴일이면 그날은 열고, 대신 쉰다고 적힌 요일을 그 주에만 휴무로 읽는다.")
    void moveWeeklyClosingToNamedDay(String restDate, List<String> substitutes) {
        // given & when
        OperatingHours hours = parse(null, restDate);

        // then
        assertThat(hours.closedDays()).containsExactly(DayOfWeek.MONDAY);
        assertThat(hours.isClosedOn(LocalDate.of(2027, 3, 1))).isFalse();
        assertThat(hours.isClosedOn(LocalDate.of(2027, 3, 8))).isTrue();
        assertThat(closedDatesIn2027(hours)).isEqualTo(substitutes);
    }

    @ParameterizedTest(name = "[{index}] {0}")
    @ValueSource(strings = {
            // 공휴일 앞의 일요일인지 뒤의 일요일인지 알 수 없다.
            "매주 월요일 (단, 월요일이 공휴일인 경우 일요일 휴무)",
            "매주 월요일 / 월요일이 공휴일인 경우 일요일 휴무",
            "매주 월요일 (단, 월요일이 공휴일인 경우 월요일 휴무)",
            "매주 월요일 (단, 월요일이 공휴일인 경우 화요일)",
            "매주 월요일 (단, 월요일이 공휴일인 경우 화요일 오전 휴무)",
            "매주 월요일 (단, 월요일이 공휴일인 경우 화요일 정상운영)",
            "매주 월요일 (단, 휴일인 경우 화요일 휴무)",
            // 화요일이 매주 휴무로 남지만 않으면 된다.
            "매주 월요일 / 월요일이 공휴일인 경우 개관, 화요일 휴관",
            "매주 월요일\n월요일이 공휴일인 경우\n화요일 휴관",
            // 월요일의 다음날은 수요일이 아니다.
            "매주 월요일 (단, 월요일이 공휴일인 경우 다음날 수요일 휴관)",
            "매주 월요일 (단, 월요일이 공휴일인 경우 다음 주 화요일 휴관)"
    })
    @DisplayName("대신 쉬는 요일이 언제인지 확정할 수 없으면 쉬는 요일을 그대로 둔다.")
    void keepWeeklyClosingWhenNamedSubstituteIsUnclear(String restDate) {
        // given & when
        OperatingHours hours = parse(null, restDate);

        // then
        assertThat(hours.closedDays()).containsExactly(DayOfWeek.MONDAY);
        assertThat(hours.isClosedOn(LocalDate.of(2027, 3, 1))).isTrue();
        assertThat(closedDatesIn2027(hours)).isEmpty();
    }

    @Test
    @DisplayName("요일이 아주 길게 이어져도 스택이 넘치지 않는다")
    void readsVeryLongWeekdayList() {
        // given
        String restDate = "매주 " + "월/".repeat(4_000);

        // when
        OperatingHours hours = parse(null, restDate);

        // then
        assertThat(hours.closedDays()).containsExactly(DayOfWeek.MONDAY);
    }

    static Stream<Arguments> longRestDateCases() {
        return Stream.of(
                Arguments.of("쉬는 요일 목록", "월요일, ".repeat(2_000) + "휴무 / 1월 1일 휴무"),
                Arguments.of("붙임표 없이 이은 요일 목록", "월요일·".repeat(2_000) + "월요일 휴무 / 1월 1일 휴무"),
                Arguments.of("'매주' 뒤의 요일 목록", "매주 " + "월 ".repeat(20_000) + "휴무 / 1월 1일 휴무"),
                Arguments.of("같은 날짜 목록", "1월 1일, ".repeat(20_000) + "월요일 휴무"),
                Arguments.of("같은 명절 목록", "월요일 휴무 / 1월 1일 휴무 / " + "설·추석 당일, ".repeat(20_000) + "휴무"),
                Arguments.of("긴 공백", "월요일 휴무 / 1월 1일" + " ".repeat(300_000) + "휴무"),
                Arguments.of("긴 공백이 된 명절 목록", "월요일 휴무 / 1월 1일 " + "설 ".repeat(100_000) + "휴무"));
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("longRestDateCases")
    @DisplayName("쉬는 날 목록이 아주 길어도 뒤쪽까지 빨리 읽는다")
    void readsVeryLongRestDateQuickly(String shape, String restDate) {
        // given & when
        OperatingHours hours = assertTimeoutPreemptively(TIME_LIMIT, () -> parse(null, restDate));

        // then
        assertThat(hours.closedDays()).containsExactly(DayOfWeek.MONDAY);
        assertThat(hours.closedMonthDays()).contains(MonthDay.of(1, 1));
    }

    /** 길이의 제곱에 비례해 느려지면 TIME_LIMIT 를 크게 넘는 길이로 늘린 글. */
    static Stream<String> longTextShapes() {
        return Stream.of(
                "월, ", "월,", "월요일 ", "월요일~", "매주 월 ", "1월 ", "1월 1일/", "09:00~18:00 ", "점심 09:00~18:00 ",
                        "(", "(휴무 ", "((1월)", "<", "<br ", "1", "1 ", " ", "\n", "/", "-", "단, ", ",", "휴무, ", "제외 ",
                        "공휴일 ", "설 ", "에는 ", "기타 ", "일요일과 공휴일이 겹치는 경우 휴무 ", "월요일이 공휴일인 경우 ");
    }

    @ParameterizedTest(name = "[{index}] ''{0}'' 반복")
    @MethodSource("longTextShapes")
    @DisplayName("어떤 모양의 긴 글도 예외 없이 빨리 끝난다")
    void finishesQuicklyForAnyLongText(String unit) {
        // given
        String text = unit.repeat(100_000 / unit.length());
        List<String> inputs = List.of(text, text + "휴무", "(" + text + ")");

        // when & then
        inputs.forEach(input -> assertTimeoutPreemptively(TIME_LIMIT, () -> {
            parse(input, null);
            parse(null, input);
        }));
    }

    private static List<String> holidaysExcept(String... excluded) {
        return HOLIDAYS_2027.stream()
                .map(date -> date.toString().substring(5))
                .filter(date -> !List.of(excluded).contains(date))
                .sorted()
                .toList();
    }

    private static OperatingHours parse(String useTime, String restDate) {
        return OperatingHoursParser.parse(useTime, restDate, HOLIDAYS_2027);
    }

    /** 요일 휴무를 뺀, 날짜로 정해진 휴무일만 "MM-dd" 로 모은다. */
    private static List<String> closedDatesIn2027(OperatingHours hours) {
        OperatingHours datesOnly = new OperatingHours(
                null, null, Set.of(), hours.closedMonthDays(), hours.closedDates(), Set.of(), true);
        return LocalDate.of(2027, 1, 1).datesUntil(LocalDate.of(2028, 1, 1))
                .filter(datesOnly::isClosedOn)
                .map(date -> date.toString().substring(5))
                .toList();
    }
}
