package travel_agency.pick_trip.domain.auth.service;

import lombok.RequiredArgsConstructor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Service;
import travel_agency.pick_trip.domain.auth.dto.request.AppleLoginRequest;
import travel_agency.pick_trip.domain.auth.dto.response.OAuthExchangeResponse;
import travel_agency.pick_trip.domain.auth.entity.ClientType;
import travel_agency.pick_trip.domain.auth.oauth2.userinfo.AppleUserInfo;
import travel_agency.pick_trip.domain.user.entity.User;
import travel_agency.pick_trip.gloal.error.ErrorCode;
import travel_agency.pick_trip.gloal.error.exception.AuthException;

/** 아이폰 앱이 받은 Apple 식별 토큰으로 로그인한다. 공개키를 기다리는 동안 DB 연결을 쥐지 않도록 트랜잭션을 걸지 않는다. */
@Service
@RequiredArgsConstructor
public class AppleLoginService {

    private final AppleIdTokenVerifier idTokenVerifier;
    private final SocialUserService socialUserService;
    private final TokenService tokenService;

    public OAuthExchangeResponse login(AppleLoginRequest request) {
        Jwt jwt = idTokenVerifier.verifyLogin(request.identityToken(), request.nonce());
        AppleUserInfo userInfo =
                new AppleUserInfo(jwt.getSubject(), jwt.getClaimAsString("email"), request.fullName());

        User user = request.createAccount() ? loginOrRegister(userInfo) : loginMember(userInfo);
        return tokenService.login(user.getUid(), ClientType.APP);
    }

    /** 카카오·Google로 가입한 사람이 모르고 새 계정을 만들지 않도록, 가입 의사를 받기 전에는 저장하지 않는다. */
    private User loginMember(AppleUserInfo userInfo) {
        return socialUserService.loginMember(userInfo)
                .orElseThrow(() -> new AuthException(ErrorCode.AUTH_APPLE_ACCOUNT_NOT_FOUND));
    }

    private User loginOrRegister(AppleUserInfo userInfo) {
        try {
            return socialUserService.loginOrRegister(userInfo);
        } catch (DataIntegrityViolationException e) {
            // 같은 계정의 가입 요청이 먼저 저장됐다. 충돌한 트랜잭션은 끝났으므로 새로 조회한다.
            return socialUserService.loginMember(userInfo).orElseThrow(() -> e);
        }
    }
}
