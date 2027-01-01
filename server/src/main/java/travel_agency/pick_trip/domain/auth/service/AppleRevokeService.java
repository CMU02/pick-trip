package travel_agency.pick_trip.domain.auth.service;

import feign.FeignException;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;
import travel_agency.pick_trip.domain.auth.client.AppleAuthClient;
import travel_agency.pick_trip.domain.auth.client.dto.AppleTokenResponse;
import travel_agency.pick_trip.domain.auth.config.AppleProperties;
import travel_agency.pick_trip.domain.user.entity.OAuthProvider;
import travel_agency.pick_trip.domain.user.entity.User;
import travel_agency.pick_trip.domain.user.repository.UserRepository;
import travel_agency.pick_trip.gloal.error.ErrorCode;
import travel_agency.pick_trip.gloal.error.ExternalApiFailure;
import travel_agency.pick_trip.gloal.error.exception.AuthException;
import travel_agency.pick_trip.gloal.error.exception.OAuthProviderException;

/**
 * 탈퇴하는 회원의 Apple 로그인 연결을 끊는다. 어떤 이유로든 끊지 못하면 {@link ErrorCode#AUTH_APPLE_REVOKE_FAILED}로 알린다.
 * Apple의 답을 기다리는 동안 DB 연결을 쥐지 않도록 트랜잭션을 걸지 않는다. Apple이 준 토큰은 저장하지 않는다.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class AppleRevokeService {

    private final UserRepository userRepository;
    private final AppleClientSecret appleClientSecret;
    private final AppleAuthClient appleAuthClient;
    private final AppleIdTokenVerifier idTokenVerifier;
    private final AppleProperties properties;

    public void revoke(UUID uid, String authorizationCode) {
        String appleUserId = userRepository.findById(uid)
                .filter(user -> user.getProvider() == OAuthProvider.APPLE)
                .map(User::getProviderUserId)
                .orElseThrow(() -> failed("Apple로 가입한 회원이 아님"));
        String clientSecret = appleClientSecret.create();
        try {
            AppleTokenResponse tokens = appleAuthClient.exchangeCode(Map.of(
                    "client_id", properties.clientId(),
                    "client_secret", clientSecret,
                    "code", authorizationCode,
                    "grant_type", "authorization_code"));
            if (tokens == null || !StringUtils.hasText(tokens.idToken()) || !StringUtils.hasText(tokens.refreshToken())) {
                throw failed("코드 교환 응답에 토큰이 없음");
            }
            // 다른 Apple 계정으로 받은 코드로 그 계정의 연결을 끊지 않게 한다.
            if (!appleUserId.equals(idTokenVerifier.verify(tokens.idToken()).getSubject())) {
                throw failed("다른 Apple 계정의 코드");
            }
            appleAuthClient.revoke(Map.of(
                    "client_id", properties.clientId(),
                    "client_secret", clientSecret,
                    "token", tokens.refreshToken(),
                    "token_type_hint", "refresh_token"));
        } catch (FeignException | OAuthProviderException e) {
            throw failed(ExternalApiFailure.summarize(e));
        }
    }

    private static AuthException failed(String reason) {
        log.warn("Apple 연결 끊기 실패 - {}", reason);
        return new AuthException(ErrorCode.AUTH_APPLE_REVOKE_FAILED);
    }
}
