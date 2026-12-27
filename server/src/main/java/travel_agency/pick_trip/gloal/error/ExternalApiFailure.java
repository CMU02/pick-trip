package travel_agency.pick_trip.gloal.error;

import feign.FeignException;
import lombok.AccessLevel;
import lombok.NoArgsConstructor;

/** 외부 API 실패를 로그에 남기는 공통 형식. */
@NoArgsConstructor(access = AccessLevel.PRIVATE)
public final class ExternalApiFailure {

    /**
     * 예외 종류와 HTTP 상태. 예: {@code SocketTimeoutException status=-1}, {@code TooManyRequests status=429}.
     * 응답을 받지 못하면 상태는 -1 이다. 메시지에는 요청 주소와 응답 본문이 들어가므로 남기지 않는다.
     */
    public static String summarize(RuntimeException e) {
        if (!(e instanceof FeignException feign)) {
            return e.getClass().getSimpleName();
        }
        Throwable reason = e.getCause() != null ? e.getCause() : e;
        return reason.getClass().getSimpleName() + " status=" + feign.status();
    }
}
