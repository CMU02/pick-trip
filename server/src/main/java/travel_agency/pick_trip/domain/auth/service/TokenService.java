package travel_agency.pick_trip.domain.auth.service;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.ExpiredJwtException;
import io.jsonwebtoken.JwtException;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import travel_agency.pick_trip.domain.auth.dto.response.OAuthExchangeResponse;
import travel_agency.pick_trip.domain.auth.dto.response.TokenRefreshResponse;
import travel_agency.pick_trip.domain.auth.entity.RefreshToken;
import travel_agency.pick_trip.domain.auth.oauth2.exchange.OAuthExchangeCodeStore;
import travel_agency.pick_trip.domain.auth.oauth2.exchange.OAuthExchangeData;
import travel_agency.pick_trip.domain.auth.repository.RefreshTokenRepository;
import travel_agency.pick_trip.domain.user.entity.User;
import travel_agency.pick_trip.domain.user.repository.UserRepository;
import travel_agency.pick_trip.gloal.error.ErrorCode;
import travel_agency.pick_trip.gloal.error.exception.AuthException;
import travel_agency.pick_trip.gloal.jwt.JwtUserInfo;
import travel_agency.pick_trip.gloal.jwt.JwtUtil;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Clock;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.UUID;

@Slf4j
@Service
public class TokenService {

    /** 교체 응답을 받지 못한 브라우저가 직전 토큰으로 다시 올 때 받아 주는 시간 (ADR 0025). */
    private static final Duration PREVIOUS_TOKEN_GRACE = Duration.ofSeconds(60);

    private final JwtUtil jwtUtil;
    private final UserRepository userRepository;
    private final RefreshTokenRepository refreshTokenRepository;
    private final OAuthExchangeCodeStore exchangeCodeStore;
    private final Clock clock;

    @Value("${jwt.refresh-token-expire-time}")
    private Long refreshTokenExpireTimeDays;

    @Autowired
    public TokenService(JwtUtil jwtUtil, UserRepository userRepository,
                        RefreshTokenRepository refreshTokenRepository, OAuthExchangeCodeStore exchangeCodeStore) {
        this(jwtUtil, userRepository, refreshTokenRepository, exchangeCodeStore, Clock.systemDefaultZone());
    }

    public TokenService(JwtUtil jwtUtil, UserRepository userRepository,
                        RefreshTokenRepository refreshTokenRepository, OAuthExchangeCodeStore exchangeCodeStore,
                        Clock clock) {
        this.jwtUtil = jwtUtil;
        this.userRepository = userRepository;
        this.refreshTokenRepository = refreshTokenRepository;
        this.exchangeCodeStore = exchangeCodeStore;
        this.clock = clock;
    }

    /**
     * OAuth 일회용 교환 코드를 실제 토큰으로 교환한다.
     *
     * <p>코드는 1회성이며(회수 즉시 소멸), 코드에 바인딩된 nonce 가 요청 nonce 와 일치해야 한다.
     * 코드가 없거나·만료·재사용이거나·nonce 가 불일치하면 {@link ErrorCode#AUTH_INVALID_EXCHANGE_CODE}
     * (401)로 실패한다. 이로써 위조 콜백/재사용 코드/개시 브라우저 불일치를 차단한다.</p>
     */
    public OAuthExchangeResponse exchange(String code, String nonce) {
        OAuthExchangeData data = exchangeCodeStore.consume(code)
                .orElseThrow(() -> new AuthException(ErrorCode.AUTH_INVALID_EXCHANGE_CODE));

        // 개시 브라우저 바인딩 검증: 코드에 묶인 nonce 와 프론트가 제출한 nonce 가 같아야 한다.
        // nonce 미바인딩(null) 코드는 검증 불가로 간주해 거부한다.
        if (data.nonce() == null || !constantTimeEquals(data.nonce(), nonce)) {
            throw new AuthException(ErrorCode.AUTH_INVALID_EXCHANGE_CODE);
        }

        return new OAuthExchangeResponse(data.accessToken(), data.refreshToken());
    }

    @Transactional
    public TokenRefreshResponse refresh(String refreshToken) {
        UUID uid = parseRefreshToken(refreshToken);

        // DB에 저장된 토큰과 일치하는지 검증한다. 로그아웃 후 재사용을 방지한다.
        RefreshToken stored = refreshTokenRepository.findByUserIdForUpdate(uid)
                .orElseThrow(() -> new AuthException(ErrorCode.AUTH_REFRESH_TOKEN_NOT_FOUND));
        LocalDateTime now = LocalDateTime.now(clock);
        boolean isCurrent = constantTimeEquals(stored.getToken(), refreshToken);
        if (!isCurrent && !isPreviousWithinGrace(stored, refreshToken, now)) {
            throw new AuthException(ErrorCode.AUTH_REFRESH_TOKEN_NOT_FOUND);
        }

        User user = userRepository.findById(uid)
                .orElseThrow(() -> new AuthException(ErrorCode.AUTH_INVALID_TOKEN));

        // 탈퇴한 사용자는 토큰 재발급을 허용하지 않는다.
        if (user.isDeleted()) {
            throw new AuthException(ErrorCode.AUTH_FORBIDDEN);
        }

        // DB에서 최신 사용자 정보를 읽어 액세스 토큰에 반영한다 (권한 변경 즉시 적용).
        JwtUserInfo jwtUserInfo = new JwtUserInfo(
                user.getUid(),
                user.getNickname(),
                user.getEmail(),
                user.getRole().name()
        );

        // 직전 토큰으로 온 요청에 또 교체하면 먼저 교체된 토큰을 받은 쪽이 무효가 된다. 현재 토큰을 그대로 준다.
        if (!isCurrent) {
            return new TokenRefreshResponse(jwtUtil.generateAccessToken(jwtUserInfo), stored.getToken());
        }

        // 리프레시 토큰도 함께 교체해 탈취된 토큰의 재사용을 방지한다 (Refresh Token Rotation).
        String newRefreshToken = jwtUtil.generateRefreshToken(jwtUserInfo);
        stored.rotate(newRefreshToken, now.plusDays(refreshTokenExpireTimeDays), now);

        return new TokenRefreshResponse(jwtUtil.generateAccessToken(jwtUserInfo), newRefreshToken);
    }

    @Transactional
    public void logout(UUID userId) {
        refreshTokenRepository.deleteById(userId);
    }

    private boolean isPreviousWithinGrace(RefreshToken stored, String refreshToken, LocalDateTime now) {
        return constantTimeEquals(stored.getPreviousToken(), refreshToken)
                && !now.isAfter(stored.getRotatedAt().plus(PREVIOUS_TOKEN_GRACE));
    }

    // 타이밍 공격을 피하기 위해 nonce·토큰 비교를 상수 시간으로 수행한다.
    private boolean constantTimeEquals(String a, String b) {
        if (a == null || b == null) {
            return false;
        }
        return MessageDigest.isEqual(
                a.getBytes(StandardCharsets.UTF_8),
                b.getBytes(StandardCharsets.UTF_8));
    }

    /** 서명과 만료를 검증하고 토큰 주인의 uid 를 돌려준다. */
    private UUID parseRefreshToken(String refreshToken) {
        try {
            Claims claims = jwtUtil.parseToken(refreshToken).getPayload();
            String subject = claims.getSubject();
            // 액세스 토큰도 서명과 subject 가 유효하므로, 행을 잠그기 전에 거른다.
            if (subject == null || claims.containsKey(JwtUtil.CLAIM_TOKEN_TYPE)) {
                throw new AuthException(ErrorCode.AUTH_INVALID_TOKEN);
            }
            return UUID.fromString(subject);
        } catch (ExpiredJwtException e) {
            throw new AuthException(ErrorCode.AUTH_EXPIRED_TOKEN);
        } catch (JwtException | IllegalArgumentException e) {
            log.error("리프레시 토큰 검증 실패 - message: {}", e.getMessage());
            throw new AuthException(ErrorCode.AUTH_INVALID_TOKEN);
        }
    }
}
