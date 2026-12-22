package travel_agency.pick_trip.domain.auth.service;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.ExpiredJwtException;
import io.jsonwebtoken.Jws;
import io.jsonwebtoken.JwtException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import travel_agency.pick_trip.domain.auth.dto.response.OAuthExchangeResponse;
import travel_agency.pick_trip.domain.auth.dto.response.TokenRefreshResponse;
import travel_agency.pick_trip.domain.auth.entity.ClientType;
import travel_agency.pick_trip.domain.auth.entity.LoginSession;
import travel_agency.pick_trip.domain.auth.oauth2.exchange.OAuthExchangeCodeStore;
import travel_agency.pick_trip.domain.auth.oauth2.exchange.OAuthExchangeData;
import travel_agency.pick_trip.domain.auth.repository.LoginSessionRepository;
import travel_agency.pick_trip.domain.user.entity.OAuthProvider;
import travel_agency.pick_trip.domain.user.entity.User;
import travel_agency.pick_trip.domain.user.repository.UserRepository;
import travel_agency.pick_trip.gloal.error.ErrorCode;
import travel_agency.pick_trip.gloal.error.exception.AuthException;
import travel_agency.pick_trip.gloal.jwt.JwtUserInfo;
import travel_agency.pick_trip.gloal.jwt.JwtUtil;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.IntStream;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.BDDMockito.given;
import static org.mockito.BDDMockito.then;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;

@ExtendWith(MockitoExtension.class)
@DisplayName("TokenService")
class TokenServiceTest {

    private TokenService tokenService;

    @Mock private JwtUtil jwtUtil;
    @Mock private UserRepository userRepository;
    @Mock private LoginSessionRepository loginSessionRepository;
    @Mock private OAuthExchangeCodeStore exchangeCodeStore;
    @Mock private PlatformTransactionManager transactionManager;

    private static final UUID USER_UID = UUID.randomUUID();
    private static final UUID SESSION_ID = UUID.randomUUID();
    private static final String STORED_REFRESH_TOKEN = "stored-refresh-token";
    private static final String NEW_ACCESS_TOKEN = "new-access-token";
    private static final String NEW_REFRESH_TOKEN = "new-refresh-token";
    private static final long REFRESH_EXPIRE_DAYS = 14L;
    private static final ZoneId ZONE = ZoneId.of("Asia/Seoul");
    private static final Clock CLOCK = Clock.fixed(Instant.parse("2026-12-22T03:00:00Z"), ZONE);
    private static final LocalDateTime NOW = LocalDateTime.now(CLOCK);

    @BeforeEach
    void setUp() {
        tokenService = new TokenService(jwtUtil, userRepository, loginSessionRepository, exchangeCodeStore,
                new TransactionTemplate(transactionManager), CLOCK);
        ReflectionTestUtils.setField(tokenService, "refreshTokenExpireTimeDays", REFRESH_EXPIRE_DAYS);
    }

    private User activeUser() {
        User user = User.builder()
                .provider(OAuthProvider.KAKAO)
                .providerUserId("kakao-id")
                .email("test@kakao.com")
                .nickname("테스트")
                .profileImageUrl(null)
                .build();
        ReflectionTestUtils.setField(user, "uid", USER_UID);
        return user;
    }

    private LoginSession storedToken() {
        return LoginSession.of(SESSION_ID, USER_UID, ClientType.WEB, STORED_REFRESH_TOKEN, NOW.plusDays(14));
    }

    private Jws<Claims> jws(String subject) {
        Claims claims = mock(Claims.class);
        given(claims.getSubject()).willReturn(subject);
        @SuppressWarnings("unchecked")
        Jws<Claims> jws = mock(Jws.class);
        given(jws.getPayload()).willReturn(claims);
        return jws;
    }

    /** 서명이 유효하고 USER_UID 의 SESSION_ID 로그인에 발급된 토큰으로 만든다. */
    private void givenSigned(String token) {
        Jws<Claims> jws = jws(USER_UID.toString());
        given(jws.getPayload().get(JwtUtil.CLAIM_SESSION_ID, String.class)).willReturn(SESSION_ID.toString());
        given(jwtUtil.parseToken(token)).willReturn(jws);
    }

    @Nested
    @DisplayName("토큰 재발급")
    class Refresh {

        @Test
        @DisplayName("유효한 리프레시 토큰으로 새 액세스 토큰과 리프레시 토큰이 반환된다")
        void refresh_validToken_returnsNewTokens() {
            // given
            givenSigned(STORED_REFRESH_TOKEN);
            given(loginSessionRepository.findByIdForUpdate(SESSION_ID)).willReturn(Optional.of(storedToken()));
            given(userRepository.findById(USER_UID)).willReturn(Optional.of(activeUser()));
            given(jwtUtil.generateAccessToken(any(), any())).willReturn(NEW_ACCESS_TOKEN);
            given(jwtUtil.generateRefreshToken(any(), any())).willReturn(NEW_REFRESH_TOKEN);

            // when
            TokenRefreshResponse response = tokenService.refresh(STORED_REFRESH_TOKEN);

            // then
            assertThat(response.accessToken()).isEqualTo(NEW_ACCESS_TOKEN);
            assertThat(response.refreshToken()).isEqualTo(NEW_REFRESH_TOKEN);
        }

        @Test
        @DisplayName("토큰 재발급 시 저장된 리프레시 토큰이 새 값으로 Rotate된다")
        void refresh_rotatesStoredRefreshToken() {
            // given
            LoginSession stored = storedToken();
            givenSigned(STORED_REFRESH_TOKEN);
            given(loginSessionRepository.findByIdForUpdate(SESSION_ID)).willReturn(Optional.of(stored));
            given(userRepository.findById(USER_UID)).willReturn(Optional.of(activeUser()));
            given(jwtUtil.generateAccessToken(any(), any())).willReturn(NEW_ACCESS_TOKEN);
            given(jwtUtil.generateRefreshToken(any(), any())).willReturn(NEW_REFRESH_TOKEN);

            // when
            tokenService.refresh(STORED_REFRESH_TOKEN);

            // then: 기존 토큰 객체의 값이 새 값으로 변경됐는지 확인
            assertThat(stored.getToken()).isEqualTo(NEW_REFRESH_TOKEN);
            assertThat(stored.getExpiresAt()).isEqualTo(NOW.plusDays(REFRESH_EXPIRE_DAYS));
            assertThat(stored.getPreviousToken()).isEqualTo(STORED_REFRESH_TOKEN);
            assertThat(stored.getRotatedAt()).isEqualTo(NOW);
        }

        /** STORED_REFRESH_TOKEN 이 {@code secondsAgo} 초 전에 NEW_REFRESH_TOKEN 으로 교체된 행. */
        private LoginSession rotatedToken(long secondsAgo) {
            LoginSession stored = storedToken();
            LocalDateTime rotatedAt = NOW.minusSeconds(secondsAgo);
            stored.rotate(NEW_REFRESH_TOKEN, rotatedAt.plusDays(REFRESH_EXPIRE_DAYS), rotatedAt);
            return stored;
        }

        @ParameterizedTest
        @ValueSource(longs = {0, 60})
        @DisplayName("교체 후 60초까지는 직전 토큰을 받아 현재 토큰을 그대로 돌려주고 다시 교체하지 않는다")
        void refresh_previousTokenWithinGrace_returnsCurrentToken(long secondsAgo) {
            // given
            LoginSession stored = rotatedToken(secondsAgo);
            givenSigned(STORED_REFRESH_TOKEN);
            given(loginSessionRepository.findByIdForUpdate(SESSION_ID)).willReturn(Optional.of(stored));
            given(userRepository.findById(USER_UID)).willReturn(Optional.of(activeUser()));
            given(jwtUtil.generateAccessToken(any(), any())).willReturn(NEW_ACCESS_TOKEN);

            // when
            TokenRefreshResponse response = tokenService.refresh(STORED_REFRESH_TOKEN);

            // then: 유예가 요청마다 늘어나지 않도록 교체 시각도 그대로여야 한다
            assertThat(response.accessToken()).isEqualTo(NEW_ACCESS_TOKEN);
            assertThat(response.refreshToken()).isEqualTo(NEW_REFRESH_TOKEN);
            assertThat(stored.getToken()).isEqualTo(NEW_REFRESH_TOKEN);
            assertThat(stored.getPreviousToken()).isEqualTo(STORED_REFRESH_TOKEN);
            assertThat(stored.getRotatedAt()).isEqualTo(NOW.minusSeconds(secondsAgo));
            then(jwtUtil).should(never()).generateRefreshToken(any(), any());
        }

        @Test
        @DisplayName("교체 후 60초가 지난 직전 토큰은 AUTH_REFRESH_TOKEN_NOT_FOUND 예외를 던진다")
        void refresh_previousTokenAfterGrace_throwsTokenNotFoundException() {
            // given
            givenSigned(STORED_REFRESH_TOKEN);
            given(loginSessionRepository.findByIdForUpdate(SESSION_ID)).willReturn(Optional.of(rotatedToken(61)));

            // when / then
            assertRefreshFails(ErrorCode.AUTH_REFRESH_TOKEN_NOT_FOUND);
        }

        @Test
        @DisplayName("두 번 교체되면 유예 안이라도 직전보다 오래된 토큰은 거절한다")
        void refresh_tokenOlderThanPrevious_throwsTokenNotFoundException() {
            // given
            LoginSession stored = rotatedToken(10);
            stored.rotate("newest-refresh-token", NOW.plusDays(REFRESH_EXPIRE_DAYS), NOW);
            givenSigned(STORED_REFRESH_TOKEN);
            given(loginSessionRepository.findByIdForUpdate(SESSION_ID)).willReturn(Optional.of(stored));

            // when / then
            assertRefreshFails(ErrorCode.AUTH_REFRESH_TOKEN_NOT_FOUND);
        }

        @Test
        @DisplayName("행의 회원이 토큰의 회원과 다르면 AUTH_REFRESH_TOKEN_NOT_FOUND 예외를 던진다")
        void refresh_sessionOfOtherUser_throwsTokenNotFoundException() {
            // given
            LoginSession others = LoginSession.of(
                    SESSION_ID, UUID.randomUUID(), ClientType.WEB, STORED_REFRESH_TOKEN, NOW.plusDays(14));
            givenSigned(STORED_REFRESH_TOKEN);
            given(loginSessionRepository.findByIdForUpdate(SESSION_ID)).willReturn(Optional.of(others));

            // when / then
            assertRefreshFails(ErrorCode.AUTH_REFRESH_TOKEN_NOT_FOUND);
        }

        @Test
        @DisplayName("sid 가 UUID 가 아니면 AUTH_INVALID_TOKEN 예외를 던진다")
        void refresh_invalidSessionId_throwsInvalidTokenException() {
            // given
            Jws<Claims> jws = jws(USER_UID.toString());
            given(jws.getPayload().get(JwtUtil.CLAIM_SESSION_ID, String.class)).willReturn("not-a-uuid");
            given(jwtUtil.parseToken(STORED_REFRESH_TOKEN)).willReturn(jws);

            // when / then
            assertRefreshFails(ErrorCode.AUTH_INVALID_TOKEN);
            then(loginSessionRepository).shouldHaveNoInteractions();
        }

        @Test
        @DisplayName("sid 없이 발급된 옛 토큰은 회원 id 를 세션 id 로 보고 교체하며, 새 토큰도 그 세션에 속한다")
        void refresh_tokenWithoutSessionId_usesUserIdAsSessionId() {
            // given: V9 가 옮긴 행은 id 가 회원 id 와 같다
            LoginSession migrated = LoginSession.of(
                    USER_UID, USER_UID, null, STORED_REFRESH_TOKEN, NOW.plusDays(14));
            Jws<Claims> jws = jws(USER_UID.toString());
            given(jwtUtil.parseToken(STORED_REFRESH_TOKEN)).willReturn(jws);
            given(loginSessionRepository.findByIdForUpdate(USER_UID)).willReturn(Optional.of(migrated));
            given(userRepository.findById(USER_UID)).willReturn(Optional.of(activeUser()));
            given(jwtUtil.generateAccessToken(any(), eq(USER_UID))).willReturn(NEW_ACCESS_TOKEN);
            given(jwtUtil.generateRefreshToken(any(), eq(USER_UID))).willReturn(NEW_REFRESH_TOKEN);

            // when
            TokenRefreshResponse response = tokenService.refresh(STORED_REFRESH_TOKEN);

            // then
            assertThat(response).isEqualTo(new TokenRefreshResponse(NEW_ACCESS_TOKEN, NEW_REFRESH_TOKEN));
            assertThat(migrated.getToken()).isEqualTo(NEW_REFRESH_TOKEN);
        }

        @Test
        @DisplayName("한 기기의 토큰을 교체해도 다른 기기의 토큰은 그대로 통한다")
        void refresh_twoDevices_rotateIndependently() {
            // given
            LoginSession web = storedToken();
            UUID appSessionId = UUID.randomUUID();
            LoginSession app = LoginSession.of(
                    appSessionId, USER_UID, ClientType.APP, "app-refresh-token", NOW.plusDays(14));
            givenSigned(STORED_REFRESH_TOKEN);
            Jws<Claims> appJws = jws(USER_UID.toString());
            given(appJws.getPayload().get(JwtUtil.CLAIM_SESSION_ID, String.class)).willReturn(appSessionId.toString());
            given(jwtUtil.parseToken("app-refresh-token")).willReturn(appJws);
            given(loginSessionRepository.findByIdForUpdate(SESSION_ID)).willReturn(Optional.of(web));
            given(loginSessionRepository.findByIdForUpdate(appSessionId)).willReturn(Optional.of(app));
            given(userRepository.findById(USER_UID)).willReturn(Optional.of(activeUser()));
            given(jwtUtil.generateRefreshToken(any(), eq(SESSION_ID))).willReturn(NEW_REFRESH_TOKEN);
            given(jwtUtil.generateRefreshToken(any(), eq(appSessionId))).willReturn("new-app-refresh-token");

            // when
            TokenRefreshResponse webResponse = tokenService.refresh(STORED_REFRESH_TOKEN);
            TokenRefreshResponse appResponse = tokenService.refresh("app-refresh-token");

            // then
            assertThat(webResponse.refreshToken()).isEqualTo(NEW_REFRESH_TOKEN);
            assertThat(appResponse.refreshToken()).isEqualTo("new-app-refresh-token");
            assertThat(web.getToken()).isEqualTo(NEW_REFRESH_TOKEN);
            assertThat(app.getToken()).isEqualTo("new-app-refresh-token");
        }

        @Test
        @DisplayName("탈퇴한 사용자는 유예 안의 직전 토큰으로도 재발급받지 못한다")
        void refresh_deletedUserWithinGrace_throwsForbiddenException() {
            // given
            User deletedUser = activeUser();
            deletedUser.withdraw();
            givenSigned(STORED_REFRESH_TOKEN);
            given(loginSessionRepository.findByIdForUpdate(SESSION_ID)).willReturn(Optional.of(rotatedToken(10)));
            given(userRepository.findById(USER_UID)).willReturn(Optional.of(deletedUser));

            // when / then
            assertRefreshFails(ErrorCode.AUTH_FORBIDDEN);
        }

        @Test
        @DisplayName("액세스 토큰으로 재발급을 요청하면 행을 잠그지 않고 AUTH_INVALID_TOKEN 예외를 던진다")
        void refresh_accessToken_throwsInvalidTokenException() {
            // given
            Jws<Claims> jws = jws(USER_UID.toString());
            given(jws.getPayload().containsKey(JwtUtil.CLAIM_TOKEN_TYPE)).willReturn(true);
            given(jwtUtil.parseToken(STORED_REFRESH_TOKEN)).willReturn(jws);

            // when / then
            assertRefreshFails(ErrorCode.AUTH_INVALID_TOKEN);
            then(loginSessionRepository).shouldHaveNoInteractions();
        }

        @ParameterizedTest
        @NullSource
        @ValueSource(strings = {"", "not-a-uuid"})
        @DisplayName("서명은 유효해도 subject 가 없거나 UUID 가 아니면 AUTH_INVALID_TOKEN 예외를 던진다")
        void refresh_invalidSubject_throwsInvalidTokenException(String subject) {
            // given
            Jws<Claims> jws = jws(subject);
            given(jwtUtil.parseToken(STORED_REFRESH_TOKEN)).willReturn(jws);

            // when / then
            assertRefreshFails(ErrorCode.AUTH_INVALID_TOKEN);
            then(loginSessionRepository).shouldHaveNoInteractions();
        }

        private void assertRefreshFails(ErrorCode expected) {
            assertThatThrownBy(() -> tokenService.refresh(STORED_REFRESH_TOKEN))
                    .isInstanceOf(AuthException.class)
                    .extracting(e -> ((AuthException) e).getErrorCode())
                    .isEqualTo(expected);
        }

        @Test
        @DisplayName("만료된 리프레시 토큰이면 AUTH_EXPIRED_TOKEN 예외를 던진다")
        void refresh_expiredToken_throwsExpiredTokenException() {
            // given
            given(jwtUtil.parseToken(STORED_REFRESH_TOKEN)).willThrow(mock(ExpiredJwtException.class));

            // when / then
            assertThatThrownBy(() -> tokenService.refresh(STORED_REFRESH_TOKEN))
                    .isInstanceOf(AuthException.class)
                    .extracting(e -> ((AuthException) e).getErrorCode())
                    .isEqualTo(ErrorCode.AUTH_EXPIRED_TOKEN);

            then(loginSessionRepository).shouldHaveNoInteractions();
        }

        @Test
        @DisplayName("위조된 리프레시 토큰이면 AUTH_INVALID_TOKEN 예외를 던진다")
        void refresh_tamperedToken_throwsInvalidTokenException() {
            // given
            given(jwtUtil.parseToken(STORED_REFRESH_TOKEN)).willThrow(mock(JwtException.class));

            // when / then
            assertThatThrownBy(() -> tokenService.refresh(STORED_REFRESH_TOKEN))
                    .isInstanceOf(AuthException.class)
                    .extracting(e -> ((AuthException) e).getErrorCode())
                    .isEqualTo(ErrorCode.AUTH_INVALID_TOKEN);

            then(loginSessionRepository).shouldHaveNoInteractions();
        }

        @Test
        @DisplayName("DB에 없는 리프레시 토큰이면 AUTH_REFRESH_TOKEN_NOT_FOUND 예외를 던진다")
        void refresh_tokenNotInDb_throwsTokenNotFoundException() {
            // given
            givenSigned(STORED_REFRESH_TOKEN);
            given(loginSessionRepository.findByIdForUpdate(SESSION_ID)).willReturn(Optional.empty());

            // when / then
            assertThatThrownBy(() -> tokenService.refresh(STORED_REFRESH_TOKEN))
                    .isInstanceOf(AuthException.class)
                    .extracting(e -> ((AuthException) e).getErrorCode())
                    .isEqualTo(ErrorCode.AUTH_REFRESH_TOKEN_NOT_FOUND);

            then(userRepository).shouldHaveNoInteractions();
        }

        @Test
        @DisplayName("탈퇴한 사용자의 토큰 재발급은 AUTH_FORBIDDEN 예외를 던진다")
        void refresh_deletedUser_throwsForbiddenException() {
            // given
            User deletedUser = activeUser();
            deletedUser.withdraw();
            givenSigned(STORED_REFRESH_TOKEN);
            given(loginSessionRepository.findByIdForUpdate(SESSION_ID)).willReturn(Optional.of(storedToken()));
            given(userRepository.findById(USER_UID)).willReturn(Optional.of(deletedUser));

            // when / then
            assertThatThrownBy(() -> tokenService.refresh(STORED_REFRESH_TOKEN))
                    .isInstanceOf(AuthException.class)
                    .extracting(e -> ((AuthException) e).getErrorCode())
                    .isEqualTo(ErrorCode.AUTH_FORBIDDEN);
        }

        @Test
        @DisplayName("재발급 시 JwtUtil에 DB에서 조회한 최신 사용자 정보가 전달된다")
        void refresh_passesLatestUserInfoToJwtUtil() {
            // given
            User user = activeUser();
            givenSigned(STORED_REFRESH_TOKEN);
            given(loginSessionRepository.findByIdForUpdate(SESSION_ID)).willReturn(Optional.of(storedToken()));
            given(userRepository.findById(USER_UID)).willReturn(Optional.of(user));
            given(jwtUtil.generateAccessToken(any(), any())).willReturn(NEW_ACCESS_TOKEN);
            given(jwtUtil.generateRefreshToken(any(), any())).willReturn(NEW_REFRESH_TOKEN);

            // when
            tokenService.refresh(STORED_REFRESH_TOKEN);

            // then
            JwtUserInfo expected = new JwtUserInfo(USER_UID, user.getNickname(), user.getEmail(), user.getRole().name());
            then(jwtUtil).should().generateAccessToken(expected, SESSION_ID);
            then(jwtUtil).should().generateRefreshToken(expected, SESSION_ID);
        }
    }

    @Nested
    @DisplayName("OAuth 교환 코드")
    class Exchange {

        private static final String CODE = "opaque-code";
        private static final String NONCE = "browser-nonce";
        private static final String EXCHANGE_ACCESS_TOKEN = "exchange-access";
        private static final String EXCHANGE_REFRESH_TOKEN = "exchange-refresh";

        private OAuthExchangeData boundData(String nonce) {
            return new OAuthExchangeData(USER_UID, ClientType.APP, nonce);
        }

        /** 유효한 코드로 교환하고, 저장된 새 세션을 돌려준다. */
        private LoginSession exchangeAndCaptureSession(LoginSession... existing) {
            given(exchangeCodeStore.consume(CODE)).willReturn(Optional.of(boundData(NONCE)));
            given(userRepository.findByIdForUpdate(USER_UID)).willReturn(Optional.of(activeUser()));
            given(loginSessionRepository.findByUserIdOrderByExpiresAtAsc(USER_UID)).willReturn(List.of(existing));
            given(jwtUtil.generateAccessToken(any(), any())).willReturn(EXCHANGE_ACCESS_TOKEN);
            given(jwtUtil.generateRefreshToken(any(), any())).willReturn(EXCHANGE_REFRESH_TOKEN);

            OAuthExchangeResponse response = tokenService.exchange(CODE, NONCE);

            assertThat(response)
                    .isEqualTo(new OAuthExchangeResponse(EXCHANGE_ACCESS_TOKEN, EXCHANGE_REFRESH_TOKEN));
            ArgumentCaptor<LoginSession> captor = ArgumentCaptor.forClass(LoginSession.class);
            then(loginSessionRepository).should().save(captor.capture());
            return captor.getValue();
        }

        private LoginSession sessionExpiringAt(LocalDateTime expiresAt) {
            return LoginSession.of(UUID.randomUUID(), USER_UID, ClientType.WEB, "token", expiresAt);
        }

        private void assertDeletedOnly(LoginSession... expected) {
            ArgumentCaptor<UUID> captor = ArgumentCaptor.forClass(UUID.class);
            then(loginSessionRepository).should(times(expected.length))
                    .deleteByIdAndUserId(captor.capture(), eq(USER_UID));
            assertThat(captor.getAllValues())
                    .containsExactlyElementsOf(Stream.of(expected).map(LoginSession::getId).toList());
        }

        @Test
        @DisplayName("유효한 코드와 일치하는 nonce면 새 세션을 저장하고 그 세션의 토큰을 반환한다")
        void exchange_validCodeAndNonce_opensSession() {
            // when
            LoginSession saved = exchangeAndCaptureSession();

            // then
            assertThat(saved.getUserId()).isEqualTo(USER_UID);
            assertThat(saved.getClient()).isEqualTo(ClientType.APP);
            assertThat(saved.getToken()).isEqualTo(EXCHANGE_REFRESH_TOKEN);
            assertThat(saved.getExpiresAt()).isEqualTo(NOW.plusDays(REFRESH_EXPIRE_DAYS));
            User user = activeUser();
            JwtUserInfo expected = new JwtUserInfo(USER_UID, user.getNickname(), user.getEmail(), user.getRole().name());
            then(jwtUtil).should().generateAccessToken(expected, saved.getId());
            then(jwtUtil).should().generateRefreshToken(expected, saved.getId());
            assertDeletedOnly();
        }

        @Test
        @DisplayName("다섯 번째 로그인까지는 다른 기기의 세션을 지우지 않는다")
        void exchange_belowLimit_keepsOtherSessions() {
            // given
            LoginSession[] four = Stream.generate(() -> sessionExpiringAt(NOW.plusDays(1)))
                    .limit(4).toArray(LoginSession[]::new);

            // when
            exchangeAndCaptureSession(four);

            // then
            assertDeletedOnly();
        }

        @Test
        @DisplayName("여섯 번째 로그인은 가장 오래 쓰지 않은 세션 하나만 밀어낸다")
        void exchange_overLimit_evictsLeastRecentlyUsed() {
            // given
            LoginSession[] five = IntStream.rangeClosed(1, 5)
                    .mapToObj(day -> sessionExpiringAt(NOW.plusDays(day))).toArray(LoginSession[]::new);

            // when
            exchangeAndCaptureSession(five);

            // then
            assertDeletedOnly(five[0]);
        }

        @Test
        @DisplayName("만료된 세션을 지워 자리가 나면 살아 있는 세션은 밀어내지 않는다")
        void exchange_fullWithExpired_deletesOnlyExpired() {
            // given
            LoginSession expired = sessionExpiringAt(NOW.minusDays(1));
            LoginSession[] five = Stream.concat(Stream.of(expired),
                    IntStream.rangeClosed(1, 4).mapToObj(day -> sessionExpiringAt(NOW.plusDays(day))))
                    .toArray(LoginSession[]::new);

            // when
            exchangeAndCaptureSession(five);

            // then
            assertDeletedOnly(expired);
        }

        @Test
        @DisplayName("교환 전에 회원 행이 지워졌으면 AUTH_INVALID_EXCHANGE_CODE 예외를 던진다")
        void exchange_missingUser_throwsInvalidExchangeCode() {
            // given
            given(exchangeCodeStore.consume(CODE)).willReturn(Optional.of(boundData(NONCE)));
            given(userRepository.findByIdForUpdate(USER_UID)).willReturn(Optional.empty());

            // when / then
            assertThatThrownBy(() -> tokenService.exchange(CODE, NONCE))
                    .isInstanceOf(AuthException.class)
                    .extracting(e -> ((AuthException) e).getErrorCode())
                    .isEqualTo(ErrorCode.AUTH_INVALID_EXCHANGE_CODE);
            then(loginSessionRepository).shouldHaveNoInteractions();
        }

        @Test
        @DisplayName("상한에 닿지 않아도 만료된 세션은 지운다")
        void exchange_deletesExpiredSessions() {
            // given
            LoginSession expired = sessionExpiringAt(NOW.minusDays(1));
            LoginSession expiringNow = sessionExpiringAt(NOW);
            LoginSession alive = sessionExpiringAt(NOW.plusSeconds(1));

            // when
            exchangeAndCaptureSession(expired, expiringNow, alive);

            // then
            assertDeletedOnly(expired, expiringNow);
        }

        @Test
        @DisplayName("교환 전에 탈퇴한 회원이면 AUTH_FORBIDDEN 예외를 던지고 세션을 만들지 않는다")
        void exchange_withdrawnUser_throwsForbidden() {
            // given
            User withdrawn = activeUser();
            withdrawn.withdraw();
            given(exchangeCodeStore.consume(CODE)).willReturn(Optional.of(boundData(NONCE)));
            given(userRepository.findByIdForUpdate(USER_UID)).willReturn(Optional.of(withdrawn));

            // when / then
            assertThatThrownBy(() -> tokenService.exchange(CODE, NONCE))
                    .isInstanceOf(AuthException.class)
                    .extracting(e -> ((AuthException) e).getErrorCode())
                    .isEqualTo(ErrorCode.AUTH_FORBIDDEN);
            then(loginSessionRepository).shouldHaveNoInteractions();
        }

        @Test
        @DisplayName("존재하지 않거나 재사용/만료된 코드면 AUTH_INVALID_EXCHANGE_CODE 예외를 던진다")
        void exchange_unknownCode_throwsInvalidExchangeCode() {
            // given: 저장소가 빈 값을 반환(없음/재사용/만료)
            given(exchangeCodeStore.consume(CODE)).willReturn(Optional.empty());

            // when / then
            assertThatThrownBy(() -> tokenService.exchange(CODE, NONCE))
                    .isInstanceOf(AuthException.class)
                    .extracting(e -> ((AuthException) e).getErrorCode())
                    .isEqualTo(ErrorCode.AUTH_INVALID_EXCHANGE_CODE);
            // 거절할 요청이 DB 커넥션을 잡지 않는다.
            then(transactionManager).shouldHaveNoInteractions();
        }

        @Test
        @DisplayName("nonce가 코드에 바인딩된 값과 다르면 AUTH_INVALID_EXCHANGE_CODE 예외를 던진다")
        void exchange_nonceMismatch_throwsInvalidExchangeCode() {
            // given
            given(exchangeCodeStore.consume(CODE)).willReturn(Optional.of(boundData(NONCE)));

            // when / then
            assertThatThrownBy(() -> tokenService.exchange(CODE, "attacker-nonce"))
                    .isInstanceOf(AuthException.class)
                    .extracting(e -> ((AuthException) e).getErrorCode())
                    .isEqualTo(ErrorCode.AUTH_INVALID_EXCHANGE_CODE);
            then(loginSessionRepository).shouldHaveNoInteractions();
        }

        @Test
        @DisplayName("코드에 nonce가 바인딩되지 않았으면(null) 검증 불가로 거부한다")
        void exchange_unboundNonce_throwsInvalidExchangeCode() {
            // given: nonce 미전달 로그인으로 발급된 코드
            given(exchangeCodeStore.consume(CODE)).willReturn(Optional.of(boundData(null)));

            // when / then
            assertThatThrownBy(() -> tokenService.exchange(CODE, NONCE))
                    .isInstanceOf(AuthException.class)
                    .extracting(e -> ((AuthException) e).getErrorCode())
                    .isEqualTo(ErrorCode.AUTH_INVALID_EXCHANGE_CODE);
        }
    }

    @Nested
    @DisplayName("로그아웃")
    class Logout {

        @Test
        @DisplayName("로그아웃하면 그 로그인의 행만 지운다")
        void logout_deletesOnlyThatSession() {
            // when
            tokenService.logout(USER_UID, SESSION_ID);

            // then
            then(loginSessionRepository).should().deleteByIdAndUserId(SESSION_ID, USER_UID);
            then(loginSessionRepository).shouldHaveNoMoreInteractions();
        }

        @Test
        @DisplayName("로그아웃 시 사용자 저장소에는 접근하지 않는다")
        void logout_doesNotAccessUserRepository() {
            // when
            tokenService.logout(USER_UID, SESSION_ID);

            // then
            then(userRepository).shouldHaveNoInteractions();
        }
    }
}
