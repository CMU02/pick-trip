package travel_agency.pick_trip.domain.itinerary.scheduling;

import java.time.LocalDate;
import java.util.List;
import java.util.stream.Stream;

/**
 * 설·추석 당일의 양력 날짜 표. 음력이라 해마다 달라지는데 JDK 에는 한국 음력이 없어 표로 둔다.
 * ICU 단기력(dangi)으로 산출했다. 표에 없는 해는 명절 휴무를 모르는 것으로 보므로 2040년이 되기 전에 늘려야 한다.
 */
enum LunarHoliday {

    SEOLLAL("2026-02-17", "2027-02-07", "2028-01-27", "2029-02-13", "2030-02-03",
            "2031-01-23", "2032-02-11", "2033-01-31", "2034-02-19", "2035-02-08",
            "2036-01-28", "2037-02-15", "2038-02-04", "2039-01-24", "2040-02-12"),
    CHUSEOK("2026-09-25", "2027-09-15", "2028-10-03", "2029-09-22", "2030-09-12",
            "2031-10-01", "2032-09-19", "2033-09-08", "2034-09-27", "2035-09-16",
            "2036-10-04", "2037-09-24", "2038-09-13", "2039-10-02", "2040-09-21");

    private final List<LocalDate> dates;

    LunarHoliday(String... dates) {
        this.dates = Stream.of(dates).map(LocalDate::parse).toList();
    }

    /** 표에 있는 모든 해의 당일. */
    List<LocalDate> dates() {
        return dates;
    }
}
