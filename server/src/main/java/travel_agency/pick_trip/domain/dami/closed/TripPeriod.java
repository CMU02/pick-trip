package travel_agency.pick_trip.domain.dami.closed;

import java.time.LocalDate;
import java.util.List;
import java.util.stream.IntStream;

/** 출발일과 박 수로 정한 여행 기간. */
public record TripPeriod(LocalDate startDate, int nights) {

    /** 날짜를 따질 수 없으면 null. */
    public static TripPeriod of(LocalDate startDate, Integer nights) {
        return startDate == null || nights == null ? null : new TripPeriod(startDate, nights);
    }

    public List<LocalDate> dates() {
        return IntStream.rangeClosed(0, nights).mapToObj(startDate::plusDays).toList();
    }

    /** 지난 대화에서 같은 말을 다시 찾으므로 같은 기간은 늘 같은 글자여야 한다. */
    public String phrase() {
        String start = monthDay(startDate);
        if (nights == 0) {
            return start + "에";
        }
        LocalDate endDate = startDate.plusDays(nights);
        String end = endDate.getMonth() == startDate.getMonth() ? endDate.getDayOfMonth() + "일" : monthDay(endDate);
        return nights == 1 ? start + "과 " + end + " 모두" : start + "부터 " + end + "까지 모두";
    }

    private static String monthDay(LocalDate date) {
        return date.getMonthValue() + "월 " + date.getDayOfMonth() + "일";
    }
}
