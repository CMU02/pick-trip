package travel_agency.pick_trip.gloal.error;

import static org.assertj.core.api.Assertions.assertThat;

import feign.FeignException;
import feign.Request;
import feign.RetryableException;
import java.net.SocketTimeoutException;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

@DisplayName("ExternalApiFailure")
class ExternalApiFailureTest {

    private static final Request REQUEST =
            Request.create(Request.HttpMethod.GET, "/path", Map.of(), null, StandardCharsets.UTF_8, null);

    @Test
    @DisplayName("원인이 있으면 원인의 종류를, 없으면 예외 자신의 종류를 상태와 함께 남긴다.")
    void summarizesKindAndStatus() {
        // given
        FeignException timeout = new RetryableException(-1, "message", Request.HttpMethod.GET,
                new SocketTimeoutException("message"), (Long) null, REQUEST);
        FeignException quota = new FeignException.TooManyRequests("message", REQUEST, null, Map.of());

        // when & then
        assertThat(ExternalApiFailure.summarize(timeout)).isEqualTo("SocketTimeoutException status=-1");
        assertThat(ExternalApiFailure.summarize(quota)).isEqualTo("TooManyRequests status=429");
        assertThat(ExternalApiFailure.summarize(new IllegalStateException("message"))).isEqualTo("IllegalStateException");
    }
}
