package travel_agency.pick_trip.domain.dami.closed;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDate;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class TripPeriodTest {

    @ParameterizedTest
    @CsvSource({
            "2027-01-11, 0, 1월 11일에",
            "2027-01-11, 1, 1월 11일과 12일 모두",
            "2027-01-11, 2, 1월 11일부터 13일까지 모두",
            "2027-01-31, 1, 1월 31일과 2월 1일 모두",
            "2027-01-30, 2, 1월 30일부터 2월 1일까지 모두"
    })
    @DisplayName("여행 기간을 정해진 말로 바꾼다.")
    void phraseDescribesPeriod(LocalDate startDate, int nights, String expected) {
        // given
        TripPeriod period = new TripPeriod(startDate, nights);

        // when
        String phrase = period.phrase();

        // then
        assertThat(phrase).isEqualTo(expected);
    }

    @Test
    @DisplayName("기간의 날짜를 출발일부터 마지막 날까지 모두 준다.")
    void datesCoverEveryDay() {
        // given
        TripPeriod period = TripPeriod.of(LocalDate.of(2027, 1, 31), 1);

        // when
        var dates = period.dates();

        // then
        assertThat(dates).containsExactly(LocalDate.of(2027, 1, 31), LocalDate.of(2027, 2, 1));
    }

    @Test
    @DisplayName("출발일이나 박 수가 없으면 기간이 없다.")
    void ofReturnsNullWhenIncomplete() {
        // given
        LocalDate startDate = LocalDate.of(2027, 1, 11);

        // when
        TripPeriod withoutNights = TripPeriod.of(startDate, null);
        TripPeriod withoutStartDate = TripPeriod.of(null, 1);

        // then
        assertThat(withoutNights).isNull();
        assertThat(withoutStartDate).isNull();
    }
}
