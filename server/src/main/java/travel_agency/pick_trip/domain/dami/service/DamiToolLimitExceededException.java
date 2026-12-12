package travel_agency.pick_trip.domain.dami.service;

/**
 * 모델이 도구 한도 안내를 무시하고 계속 부를 때 도구 루프를 끊는다.
 * Spring AI 는 도구 예외를 모델에게 문자열로 돌려주므로, 설정에서 이 예외만 호출 밖으로 다시 던지게 한다.
 */
public class DamiToolLimitExceededException extends RuntimeException {

    public DamiToolLimitExceededException() {
        super("담이 도구 호출 한도 초과");
    }
}
