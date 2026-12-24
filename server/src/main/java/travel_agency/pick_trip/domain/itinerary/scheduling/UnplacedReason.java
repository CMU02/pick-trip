package travel_agency.pick_trip.domain.itinerary.scheduling;

/**
 * 고른 장소를 일정에 넣지 못한 이유. 이름이 그대로 API 응답 값이라 바꾸면 클라이언트가 깨진다.
 * 확인하는 순서대로 적는다. {@link MissingPlacePlanner} 가 이 순서로 가장 가까웠던 자리의 이유를 고른다.
 */
public enum UnplacedReason {

    /** 여행 기간 내내 휴무다. */
    CLOSED,

    /** 어디에 넣어도 운영시간 안에 관람을 마칠 수 없다. */
    OUT_OF_HOURS,

    /** 넣으면 다른 장소의 관람이 운영시간을 넘기거나, 이미 넘긴 장소가 더 늦어진다. */
    CONFLICT,

    /** 넣으면 하루가 {@link SchedulingPolicy#DAY_SOFT_END} 를 넘겨 끝난다. */
    NO_TIME
}
