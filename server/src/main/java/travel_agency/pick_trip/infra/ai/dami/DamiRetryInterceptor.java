package travel_agency.pick_trip.infra.ai.dami;

import java.io.IOException;
import java.io.InterruptedIOException;
import java.time.Duration;
import java.util.concurrent.ThreadLocalRandom;
import lombok.extern.slf4j.Slf4j;
import okhttp3.Interceptor;
import okhttp3.Response;

/**
 * 일찍 실패한 모델 요청만 잠깐 기다렸다가 다시 보낸다.
 * HTTP 요청 단계에서 하므로 이미 끝난 도구 호출은 되풀이하지 않고, 대기와 재시도가 모두 요청 하나의 제한 시간에 들어간다.
 * SDK 재시도는 제한 시간을 시도마다 새로 주고 Retry-After 를 상한 없이 기다려 쓰지 않는다.
 */
@Slf4j
class DamiRetryInterceptor implements Interceptor {

    private static final long SPEND_LIMIT_PEEK_BYTES = 4096;

    private final Duration retryWithin;
    private final Duration firstWait;

    /**
     * @param retryWithin 첫 요청부터 이 시간 안에 시작할 수 있을 때만 다시 보낸다.
     * @param firstWait 첫 대기. 429 는 계속 이만큼씩, 나머지는 다시 보낼 때마다 두 배로 기다린다.
     */
    DamiRetryInterceptor(Duration retryWithin, Duration firstWait) {
        this.retryWithin = retryWithin;
        this.firstWait = firstWait;
    }

    @Override
    public Response intercept(Chain chain) throws IOException {
        long startNanos = System.nanoTime();
        for (int retries = 0; ; retries++) {
            Response response = null;
            IOException failure = null;
            try {
                response = chain.proceed(chain.request());
            } catch (InterruptedIOException e) {
                // 제한 시간을 넘긴 것이라 다시 보낼 시간이 없다.
                throw e;
            } catch (IOException e) {
                failure = e;
            }

            Duration wait = waitBefore(retries, response);
            Duration elapsed = Duration.ofNanos(System.nanoTime() - startNanos);
            boolean retryable = response == null ? !chain.call().isCanceled() : isRetryable(response);
            if (!retryable || elapsed.plus(wait).compareTo(retryWithin) > 0) {
                if (failure != null) {
                    throw failure;
                }
                return response;
            }

            log.warn("담이 모델 요청을 다시 보냅니다. cause={} retry={} waitMs={}",
                    response == null ? failure.getClass().getSimpleName() : response.code(), retries + 1, wait.toMillis());
            if (response != null) {
                response.close();
            }
            sleep(wait);
        }
    }

    /** SDK 와 같은 기준이다. x-should-retry 헤더가 있으면 그 값을, 없으면 상태 코드를 따른다. */
    private static boolean isRetryable(Response response) {
        if (response.isSuccessful()) {
            return false;
        }
        String shouldRetry = response.header("x-should-retry");
        if (shouldRetry != null) {
            return Boolean.parseBoolean(shouldRetry);
        }
        int status = response.code();
        return status == 408 || status == 409 || status >= 500 || (status == 429 && !isSpendLimit(response));
    }

    /** 월 사용 한도에 걸린 429 는 한도가 풀릴 때까지 계속 실패한다. 본문을 읽지 못하면 다시 보내지 않고 그대로 넘긴다. */
    private static boolean isSpendLimit(Response response) {
        try {
            return response.peekBody(SPEND_LIMIT_PEEK_BYTES).string().contains("enforced_spend_limit_reached");
        } catch (IOException e) {
            return true;
        }
    }

    /**
     * 동시 요청 한도(429)는 앞선 요청이 끝날 때마다 자리가 나므로 간격을 늘리지 않는다. 늘리면 난 자리를 놓친다.
     * 함께 실패한 요청들이 같은 때에 다시 몰리지 않도록 조금씩 어긋나게 기다린다.
     */
    private Duration waitBefore(int retries, Response response) {
        boolean rateLimited = response != null && response.code() == 429;
        Duration wait = rateLimited ? firstWait : firstWait.multipliedBy(1L << retries);
        String retryAfter = response == null ? null : response.header("retry-after");
        // 초 단위 숫자만 읽는다. 날짜 형식이면 기본 대기를 쓴다.
        if (retryAfter != null && retryAfter.matches("\\d{1,9}")) {
            Duration asked = Duration.ofSeconds(Long.parseLong(retryAfter));
            wait = asked.compareTo(wait) > 0 ? asked : wait;
        }
        return wait.plusMillis(ThreadLocalRandom.current().nextLong(firstWait.toMillis() / 2 + 1));
    }

    private static void sleep(Duration wait) throws InterruptedIOException {
        try {
            Thread.sleep(wait);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new InterruptedIOException("재시도 대기가 중단되었습니다.");
        }
    }
}
