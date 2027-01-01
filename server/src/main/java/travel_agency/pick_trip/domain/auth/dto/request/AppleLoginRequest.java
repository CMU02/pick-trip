package travel_agency.pick_trip.domain.auth.dto.request;

import jakarta.validation.constraints.NotBlank;

/**
 * Apple 로그인 요청.
 *
 * @param identityToken 앱이 Apple에서 받은 식별 토큰
 * @param nonce         앱이 만든 nonce 원문. 토큰에는 이 값의 SHA-256 소문자 hex가 들어 있다.
 * @param fullName      Apple은 첫 동의 때만 이름을 준다. 그 뒤로는 비어 있다.
 * @param createAccount 회원이 없을 때 새로 가입할지. 보내지 않으면 가입하지 않는다.
 */
public record AppleLoginRequest(
        @NotBlank String identityToken,
        @NotBlank String nonce,
        String fullName,
        Boolean createAccount
) {
    public AppleLoginRequest {
        createAccount = Boolean.TRUE.equals(createAccount);
    }
}
