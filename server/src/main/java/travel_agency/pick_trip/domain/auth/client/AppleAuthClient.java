package travel_agency.pick_trip.domain.auth.client;

import java.util.Map;
import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import travel_agency.pick_trip.domain.auth.client.dto.AppleTokenResponse;

/** Apple 로그인 연결 끊기. 본문은 모두 form 형식이다. */
@FeignClient(
        name = "apple-auth",
        url = "${apple.base-url}",
        configuration = AppleAuthFeignConfig.class
)
public interface AppleAuthClient {

    /** 앱이 받은 authorizationCode를 토큰으로 바꾼다. */
    @PostMapping(value = "/auth/token", consumes = MediaType.APPLICATION_FORM_URLENCODED_VALUE)
    AppleTokenResponse exchangeCode(@RequestBody Map<String, ?> form);

    /** 토큰을 폐기하면 그 회원과 앱의 연결이 끊긴다. */
    @PostMapping(value = "/auth/revoke", consumes = MediaType.APPLICATION_FORM_URLENCODED_VALUE)
    void revoke(@RequestBody Map<String, ?> form);
}
