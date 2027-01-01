package travel_agency.pick_trip.gloal.error.exception;

import travel_agency.pick_trip.gloal.error.ErrorCode;

/**
 * 담이(AI 대화) 도메인 예외.
 * 호출 제한 초과, 응답 타임아웃, 외부 AI 호출 실패, 기기 id 누락, AI 답변 신고 한도 초과 등을 표현한다.
 */
public class DamiException extends PickTripException {
    public DamiException(ErrorCode errorCode) {
        super(errorCode);
    }
}
