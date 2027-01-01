package travel_agency.pick_trip.domain.auth.client.dto;

import com.fasterxml.jackson.annotation.JsonProperty;

/** 코드 교환 응답에서 연결을 끊는 데 필요한 값만 받는다. 저장하지 않고 로그에도 남기지 않는다. */
public record AppleTokenResponse(
        @JsonProperty("id_token") String idToken,
        @JsonProperty("refresh_token") String refreshToken
) {}
