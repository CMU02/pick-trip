package travel_agency.pick_trip.domain.auth.dto.request;

import jakarta.validation.constraints.NotBlank;

/** @param authorizationCode 탈퇴 직전에 앱이 Apple에서 새로 받은 일회용 코드 */
public record AppleRevokeRequest(
        @NotBlank String authorizationCode
) {}
