package travel_agency.pick_trip.domain.dami.service;

/**
 * 한 턴 시간 상한이 지난 뒤 모델이 도구를 또 부를 때 도구 루프를 끊는다. HTTP 타임아웃은 요청마다라,
 * 도구 왕복이 쌓이면 한 턴이 그 몇 배로 길어진다. 설정에서 이 예외도 호출 밖으로 다시 던지게 한다.
 */
public class DamiTurnTimeoutException extends RuntimeException {

    public DamiTurnTimeoutException() {
        super("담이 한 턴 시간 상한 초과");
    }
}
