package travel_agency.pick_trip.domain.itinerary.scheduling;

/** 고른 장소지만 일정에 넣지 못한 장소와 그 이유. */
public record UnplacedPlace(SchedulingPlace place, UnplacedReason reason) {

    /** 사용자에게 보여줄 이유 문장. */
    public String message() {
        return switch (reason) {
            case CLOSED -> "여행 기간 동안 모두 휴무예요.";
            case OUT_OF_HOURS -> "운영시간%s 안에 들를 수 있는 시간이 없어요.".formatted(hoursText());
            case CONFLICT -> "넣으면 다른 장소가 운영시간을 넘겨요.";
            case NO_TIME -> "넣으면 하루 일정이 밤 9시를 넘어요.";
        };
    }

    /** 개장·폐장 중 하나라도 모르면 반쪽짜리 시간을 보여 주지 않고 비운다. */
    private String hoursText() {
        OperatingHours hours = place.operatingHours();
        return hours.hasHours()
                ? "(%s~%s)".formatted(hhmm(hours.openMinuteOfDay()), hhmm(hours.closeMinuteOfDay()))
                : "";
    }

    private static String hhmm(int minuteOfDay) {
        return "%02d:%02d".formatted(minuteOfDay / 60, minuteOfDay % 60);
    }
}
