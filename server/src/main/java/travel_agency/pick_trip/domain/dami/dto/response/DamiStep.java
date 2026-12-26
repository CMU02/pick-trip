package travel_agency.pick_trip.domain.dami.dto.response;

/** 담이 대화가 지금 서 있는 단계. 답마다 서버가 하나를 정한다. */
public enum DamiStep {
    REGION,
    PLACES,
    DATE,
    CLOSED,
    PLAN
}
