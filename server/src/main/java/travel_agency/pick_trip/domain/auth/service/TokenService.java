package travel_agency.pick_trip.domain.auth.service;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.ExpiredJwtException;
import io.jsonwebtoken.JwtException;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import travel_agency.pick_trip.domain.auth.dto.response.OAuthExchangeResponse;
import travel_agency.pick_trip.domain.auth.dto.response.TokenRefreshResponse;
import travel_agency.pick_trip.domain.auth.entity.ClientType;
import travel_agency.pick_trip.domain.auth.entity.LoginSession;
import travel_agency.pick_trip.domain.auth.oauth2.exchange.OAuthExchangeCodeStore;
import travel_agency.pick_trip.domain.auth.oauth2.exchange.OAuthExchangeData;
import travel_agency.pick_trip.domain.auth.repository.LoginSessionRepository;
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
import java.util.List;
import java.util.UUID;

@Slf4j
@Service
public class TokenService {

    /** 교체 응답을 받지 못한 브라우저가 직전 토큰으로 다시 올 때 받아 주는 시간 (ADR 0025). */
    private static final Duration PREVIOUS_TOKEN_GRACE = Duration.ofSeconds(60);

    /** 회원 한 명이 동시에 유지할 수 있는 로그인 수 (ADR 0027). */
    static final int MAX_SESSIONS_PER_USER = 5;

    private final JwtUtil jwtUtil;
    private final UserRepository userRepository;
    private final LoginSessionRepository loginSessionRepository;
    private final OAuthExchangeCodeStore exchangeCodeStore;
    private final TransactionTemplate transactionTemplate;
    private final Clock clock;

    @Value("${jwt.refresh-token-expire-time}")
    private Long refreshTokenExpireTimeDays;

    @Autowired
    public TokenService(JwtUtil jwtUtil, UserRepository userRepository,
                        LoginSessionRepository loginSessionRepository, OAuthExchangeCodeStore exchangeCodeStore,
                        TransactionTemplate transactionTemplate) {
        this(jwtUtil, userRepository, loginSessionRepository, exchangeCodeStore, transactionTemplate,
                Clock.systemDefaultZone());
    }

    public TokenService(JwtUtil jwtUtil, UserRepository userRepository,
                        LoginSessionRepository loginSessionRepository, OAuthExchangeCodeStore exchangeCodeStore,
                        TransactionTemplate transactionTemplate, Clock clock) {
        this.jwtUtil = jwtUtil;
        this.userRepository = userRepository;
        this.loginSessionRepository = loginSessionRepository;
        this.exchangeCodeStore = exchangeCodeStore;
        this.transactionTemplate = transactionTemplate;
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

        // 누구나 부를 수 있는 API 라, 위에서 거절할 요청이 DB 커넥션을 잡지 않도록 여기서부터 트랜잭션을 연다.
        return login(data.userId(), data.client());
    }

    /** 공급자 확인을 이미 마친 회원의 로그인을 저장하고 토큰을 만든다. */
    public OAuthExchangeResponse login(UUID userId, ClientType client) {
        return transactionTemplate.execute(status -> openSession(userId, client));
    }

    private OAuthExchangeResponse openSession(UUID userId, ClientType client) {
        // 이 트랜잭션의 첫 조회여야 한다. 잠금을 기다리기 전에 다른 조회를 하면 그 시점의 스냅샷이 굳어
        // 먼저 끝난 로그인의 세션이 아래 목록에서 빠지고 상한을 넘게 된다.
        User user = userRepository.findByIdForUpdate(userId)
                .orElseThrow(() -> new AuthException(ErrorCode.AUTH_INVALID_EXCHANGE_CODE));

        // 소셜 로그인을 마친 뒤 교환하기 전에 다른 기기에서 탈퇴했을 수 있다.
        if (user.isDeleted()) {
            throw new AuthException(ErrorCode.AUTH_FORBIDDEN);
        }

        LocalDateTime now = LocalDateTime.now(clock);
        makeRoomForNewSession(userId, now);

        UUID sessionId = UUID.randomUUID();
        JwtUserInfo jwtUserInfo = toJwtUserInfo(user);
        String refreshToken = jwtUtil.generateRefreshToken(jwtUserInfo, sessionId);
        loginSessionRepository.save(LoginSession.of(
                sessionId, userId, client, refreshToken, now.plusDays(refreshTokenExpireTimeDays)));

        return new OAuthExchangeResponse(jwtUtil.generateAccessToken(jwtUserInfo, sessionId), refreshToken);
    }

    /** 만료된 세션을 지우고, 새 세션을 더해도 상한을 넘지 않도록 가장 오래 쓰지 않은 것부터 지운다. */
    private void makeRoomForNewSession(UUID userId, LocalDateTime now) {
        // expires_at 은 갱신할 때마다 그 시각 + 14일이 되므로 마지막으로 쓴 순서와 같고, 만료된 것도 앞에 모인다.
        List<LoginSession> sessions = loginSessionRepository.findByUserIdOrderByExpiresAtAsc(userId);
        long expired = sessions.stream().filter(session -> !session.getExpiresAt().isAfter(now)).count();
        long overLimit = sessions.size() - (MAX_SESSIONS_PER_USER - 1);

        sessions.stream()
                .limit(Math.max(expired, overLimit))
                .forEach(session -> loginSessionRepository.deleteByIdAndUserId(session.getId(), userId));
    }

    @Transactional
    public TokenRefreshResponse refresh(String refreshToken) {
        TokenOwner owner = parseRefreshToken(refreshToken);

        // DB에 저장된 토큰과 일치하는지 검증한다. 로그아웃 후 재사용을 방지한다.
        LoginSession stored = loginSessionRepository.findByIdForUpdate(owner.sessionId())
                .filter(session -> session.getUserId().equals(owner.userId()))
                .orElseThrow(() -> new AuthException(ErrorCode.AUTH_REFRESH_TOKEN_NOT_FOUND));
        LocalDateTime now = LocalDateTime.now(clock);
        boolean isCurrent = constantTimeEquals(stored.getToken(), refreshToken);
        if (!isCurrent && !isPreviousWithinGrace(stored, refreshToken, now)) {
            throw new AuthException(ErrorCode.AUTH_REFRESH_TOKEN_NOT_FOUND);
        }

        User user = userRepository.findById(owner.userId())
                .orElseThrow(() -> new AuthException(ErrorCode.AUTH_INVALID_TOKEN));

        // 탈퇴한 사용자는 토큰 재발급을 허용하지 않는다.
        if (user.isDeleted()) {
            throw new AuthException(ErrorCode.AUTH_FORBIDDEN);
        }

        // DB에서 최신 사용자 정보를 읽어 액세스 토큰에 반영한다 (권한 변경 즉시 적용).
        JwtUserInfo jwtUserInfo = toJwtUserInfo(user);
        String accessToken = jwtUtil.generateAccessToken(jwtUserInfo, stored.getId());

        // 직전 토큰으로 온 요청에 또 교체하면 먼저 교체된 토큰을 받은 쪽이 무효가 된다. 현재 토큰을 그대로 준다.
        if (!isCurrent) {
            return new TokenRefreshResponse(accessToken, stored.getToken());
        }

        // 리프레시 토큰도 함께 교체해 탈취된 토큰의 재사용을 방지한다 (Refresh Token Rotation).
        String newRefreshToken = jwtUtil.generateRefreshToken(jwtUserInfo, stored.getId());
        stored.rotate(newRefreshToken, now.plusDays(refreshTokenExpireTimeDays), now);

        return new TokenRefreshResponse(accessToken, newRefreshToken);
    }

    /** 그 로그인만 끝낸다. 다른 기기의 로그인은 그대로 둔다. */
    @Transactional
    public void logout(UUID userId, UUID sessionId) {
        loginSessionRepository.deleteByIdAndUserId(sessionId, userId);
    }

    private JwtUserInfo toJwtUserInfo(User user) {
        return new JwtUserInfo(
                user.getUid(),
                user.getNickname(),
                user.getEmail(),
                user.getRole().name()
        );
    }

    private boolean isPreviousWithinGrace(LoginSession stored, String refreshToken, LocalDateTime now) {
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

    /** 서명과 만료를 검증하고 토큰 주인과 그 로그인의 id 를 돌려준다. */
    private TokenOwner parseRefreshToken(String refreshToken) {
        try {
            Claims claims = jwtUtil.parseToken(refreshToken).getPayload();
            String subject = claims.getSubject();
            // 액세스 토큰도 서명과 subject 가 유효하므로, 행을 잠그기 전에 거른다.
            if (subject == null || claims.containsKey(JwtUtil.CLAIM_TOKEN_TYPE)) {
                throw new AuthException(ErrorCode.AUTH_INVALID_TOKEN);
            }
            return new TokenOwner(UUID.fromString(subject), JwtUtil.sessionId(claims));
        } catch (ExpiredJwtException e) {
            throw new AuthException(ErrorCode.AUTH_EXPIRED_TOKEN);
        } catch (JwtException | IllegalArgumentException e) {
            log.error("리프레시 토큰 검증 실패 - message: {}", e.getMessage());
            throw new AuthException(ErrorCode.AUTH_INVALID_TOKEN);
        }
    }

    private record TokenOwner(UUID userId, UUID sessionId) {}
}
