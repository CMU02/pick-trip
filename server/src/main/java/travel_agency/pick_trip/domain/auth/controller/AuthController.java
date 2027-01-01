package travel_agency.pick_trip.domain.auth.controller;

import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import travel_agency.pick_trip.domain.auth.dto.request.AppleLoginRequest;
import travel_agency.pick_trip.domain.auth.dto.request.OAuthExchangeRequest;
import travel_agency.pick_trip.domain.auth.dto.request.TokenRefreshRequest;
import travel_agency.pick_trip.domain.auth.dto.response.OAuthExchangeResponse;
import travel_agency.pick_trip.domain.auth.dto.response.TokenRefreshResponse;
import travel_agency.pick_trip.domain.auth.service.AppleLoginService;
import travel_agency.pick_trip.domain.auth.service.TokenService;
import travel_agency.pick_trip.gloal.jwt.JwtUserPrincipal;

/**
 * 카카오·Google 로그인의 시작·콜백은 Spring Security 의 oauth2Login 이 처리하므로 여기에 없다.
 * 시작: GET /oauth2/authorization/{kakao|google}, 콜백: GET /login/oauth2/code/{kakao|google}
 */
@RestController
@RequestMapping("/api/v1/auth")
@RequiredArgsConstructor
public class AuthController {

    private final TokenService tokenService;
    private final AppleLoginService appleLoginService;

    /**
     * 소셜 로그인 성공 콜백에서 받은 일회용 code 를 실제 토큰으로 교환한다.
     * 토큰을 URL 쿼리로 노출하지 않기 위한 엔드포인트로, nonce 로 개시 브라우저를 검증한다.
     */
    @PostMapping("/oauth/exchange")
    public ResponseEntity<OAuthExchangeResponse> exchange(@Valid @RequestBody OAuthExchangeRequest request) {
        return ResponseEntity.ok(tokenService.exchange(request.code(), request.nonce()));
    }

    /** 아이폰 앱의 Apple 로그인. 회원이 없으면 404로 알리고, 가입 의사를 담아 다시 보낼 때만 회원을 만든다. */
    @PostMapping("/apple")
    public ResponseEntity<OAuthExchangeResponse> appleLogin(@Valid @RequestBody AppleLoginRequest request) {
        return ResponseEntity.ok(appleLoginService.login(request));
    }

    @PostMapping("/token/refresh")
    public ResponseEntity<TokenRefreshResponse> refresh(@Valid @RequestBody TokenRefreshRequest request) {
        return ResponseEntity.ok(tokenService.refresh(request.refreshToken()));
    }

    /** 요청에 쓴 토큰의 로그인만 끝낸다. 다른 기기의 로그인은 그대로 둔다. */
    @DeleteMapping("/logout")
    public ResponseEntity<Void> logout(@AuthenticationPrincipal JwtUserPrincipal principal) {
        tokenService.logout(principal.getUid(), principal.getSessionId());
        return ResponseEntity.noContent().build();
    }
}
