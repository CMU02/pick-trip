package travel_agency.pick_trip.domain.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.stream.IntStream;
import java.util.stream.Stream;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpHeaders;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.mysql.MySQLContainer;
import travel_agency.pick_trip.domain.auth.dto.response.OAuthExchangeResponse;
import travel_agency.pick_trip.domain.auth.dto.response.TokenRefreshResponse;
import travel_agency.pick_trip.domain.auth.entity.ClientType;
import travel_agency.pick_trip.domain.auth.entity.LoginSession;
import travel_agency.pick_trip.domain.auth.oauth2.exchange.OAuthExchangeCodeStore;
import travel_agency.pick_trip.domain.auth.oauth2.exchange.OAuthExchangeData;
import travel_agency.pick_trip.domain.auth.repository.LoginSessionRepository;
import travel_agency.pick_trip.domain.auth.service.TokenService;
import travel_agency.pick_trip.domain.user.entity.OAuthProvider;
import travel_agency.pick_trip.domain.user.entity.User;
import travel_agency.pick_trip.domain.user.repository.UserRepository;
import travel_agency.pick_trip.domain.user.service.UserService;
import travel_agency.pick_trip.gloal.error.ErrorCode;
import travel_agency.pick_trip.gloal.error.exception.AuthException;

/**
 * 코드 교환부터 로그아웃·탈퇴까지를 실제 MySQL 과 보안 필터로 검증한다.
 * 동시에 온 요청이 서로 커밋한 값을 봐야 하므로 테스트에 {@code @Transactional} 을 붙이지 않는다.
 */
@DisplayName("기기별 로그인")
@SpringBootTest
@AutoConfigureMockMvc
@Testcontainers
class LoginSessionFlowTest {

    private static final String NONCE = "nonce";

    @Container
    @ServiceConnection
    static final MySQLContainer MYSQL = new MySQLContainer("mysql:8.4");

    @Autowired private MockMvc mockMvc;
    @Autowired private TokenService tokenService;
    @Autowired private UserService userService;
    @Autowired private OAuthExchangeCodeStore exchangeCodeStore;
    @Autowired private UserRepository userRepository;
    @Autowired private LoginSessionRepository loginSessionRepository;
    @Autowired private PlatformTransactionManager transactionManager;

    @Value("${jwt.secret-key}")
    private String secretKey;

    @Test
    @DisplayName("웹과 앱에 함께 로그인하면 토큰이 따로 교체되고, 웹에서 로그아웃해도 앱은 유지된다.")
    void devicesRefreshAndLogOutIndependently() throws Exception {
        // given
        UUID uid = saveUser();
        OAuthExchangeResponse web = login(uid, ClientType.WEB);
        OAuthExchangeResponse app = login(uid, ClientType.APP);

        // when
        TokenRefreshResponse refreshedWeb = tokenService.refresh(web.refreshToken());
        TokenRefreshResponse refreshedApp = tokenService.refresh(app.refreshToken());
        logout(refreshedWeb.accessToken());

        // then
        assertRefreshFails(refreshedWeb.refreshToken());
        assertThat(tokenService.refresh(refreshedApp.refreshToken()).refreshToken()).isNotBlank();
        assertThat(sessions(uid)).extracting(LoginSession::getClient).containsExactly(ClientType.APP);
    }

    @Test
    @DisplayName("인증 헤더 없이 로그아웃하면 401을 반환한다.")
    void logoutWithoutTokenIsUnauthorized() throws Exception {
        mockMvc.perform(delete("/api/v1/auth/logout"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value(ErrorCode.AUTH_REQUIRED.name()));
    }

    @Test
    @DisplayName("만료된 토큰으로 로그아웃하면 401을 반환하고 세션은 남는다.")
    void logoutWithExpiredTokenKeepsSession() throws Exception {
        // given
        UUID uid = saveUser();
        login(uid, ClientType.WEB);
        UUID sessionId = sessions(uid).getFirst().getId();
        String expired = token(uid, Map.of("typ", "access", "role", "USER", "sid", sessionId.toString()),
                Instant.now().minusSeconds(60));

        // when / then
        mockMvc.perform(delete("/api/v1/auth/logout").header(HttpHeaders.AUTHORIZATION, "Bearer " + expired))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value(ErrorCode.AUTH_EXPIRED_TOKEN.name()));
        assertThat(sessions(uid)).hasSize(1);
    }

    @Test
    @DisplayName("세션 다섯 개의 만료 시각이 새 세션보다 늦어도 방금 만든 세션은 남는다.")
    void newSessionSurvivesWhenOthersExpireLater() {
        // given
        UUID uid = saveUser();
        IntStream.range(0, 5).forEach(i -> loginSessionRepository.save(LoginSession.of(
                UUID.randomUUID(), uid, ClientType.WEB, "token-" + i, LocalDateTime.now().plusDays(30))));

        // when
        OAuthExchangeResponse response = login(uid, ClientType.APP);

        // then
        assertThat(sessions(uid)).hasSize(5)
                .extracting(LoginSession::getToken).contains(response.refreshToken());
    }

    @Test
    @DisplayName("sid 없이 발급된 옛 토큰으로도 옮긴 행을 갱신하고 로그아웃할 수 있다.")
    void tokensIssuedBeforeMigrationKeepWorking() throws Exception {
        // given
        UUID uid = saveUser();
        String oldRefreshToken = tokenWithoutSessionId(uid, Map.of());
        String oldAccessToken = tokenWithoutSessionId(uid, Map.of("typ", "access", "role", "USER"));
        loginSessionRepository.save(
                LoginSession.of(uid, uid, null, oldRefreshToken, LocalDateTime.now().plusDays(1)));
        login(uid, ClientType.APP);

        // when
        TokenRefreshResponse refreshed = tokenService.refresh(oldRefreshToken);
        TokenRefreshResponse refreshedAgain = tokenService.refresh(refreshed.refreshToken());
        logout(oldAccessToken);

        // then
        assertRefreshFails(refreshedAgain.refreshToken());
        assertThat(sessions(uid)).extracting(LoginSession::getClient).containsExactly(ClientType.APP);
    }

    @Test
    @DisplayName("같은 회원이 동시에 여러 번 로그인해도 모두 성공하고 세션은 다섯 개를 넘지 않는다.")
    void concurrentLoginsOfOneUserStayWithinLimit() throws Exception {
        // given
        UUID uid = saveUser();

        // when
        List<OAuthExchangeResponse> responses = loginConcurrently(Stream.generate(() -> uid).limit(20).toList());

        // then
        assertThat(responses).hasSize(20);
        assertThat(sessions(uid)).hasSize(5);
    }

    @Test
    @DisplayName("서로 다른 회원이 동시에 오래된 세션을 밀어내며 로그인해도 데드락 없이 성공한다.")
    void concurrentLoginsOfDifferentUsersDoNotDeadlock() throws Exception {
        // given
        List<UUID> uids = Stream.generate(this::saveUser).limit(8).toList();
        uids.forEach(uid -> IntStream.range(0, 5).forEach(i -> login(uid, ClientType.WEB)));

        // when
        List<OAuthExchangeResponse> responses =
                loginConcurrently(IntStream.range(0, 40).mapToObj(i -> uids.get(i % uids.size())).toList());

        // then
        assertThat(responses).hasSize(40);
        assertThat(uids).allSatisfy(uid -> assertThat(sessions(uid)).hasSize(5));
    }

    @Test
    @DisplayName("탈퇴하면 탈퇴 상태가 저장되고 모든 기기의 세션이 사라진다.")
    void withdrawEndsEverySession() {
        // given
        UUID uid = saveUser();
        UUID otherUid = saveUser();
        login(uid, ClientType.WEB);
        login(uid, ClientType.APP);
        login(otherUid, ClientType.WEB);

        // when
        userService.withdraw(uid);

        // then
        assertThat(userRepository.findById(uid).orElseThrow().isDeleted()).isTrue();
        assertThat(sessions(uid)).isEmpty();
        assertThat(sessions(otherUid)).hasSize(1);
    }

    @Test
    @DisplayName("탈퇴와 겹친 로그인은 탈퇴를 기다렸다가 거절되고 세션을 남기지 않는다.")
    void loginDuringWithdrawalIsRejected() {
        // given
        UUID uid = saveUser();
        TransactionTemplate transaction = new TransactionTemplate(transactionManager);

        // when
        CompletableFuture<OAuthExchangeResponse> login = transaction.execute(status -> {
            userService.withdraw(uid);
            CompletableFuture<OAuthExchangeResponse> other =
                    CompletableFuture.supplyAsync(() -> login(uid, ClientType.WEB));
            assertThatThrownBy(() -> other.get(500, TimeUnit.MILLISECONDS)).isInstanceOf(TimeoutException.class);
            return other;
        });

        // then
        assertThat(login).failsWithin(10, TimeUnit.SECONDS)
                .withThrowableThat()
                .havingCause()
                .isInstanceOfSatisfying(AuthException.class,
                        e -> assertThat(e.getErrorCode()).isEqualTo(ErrorCode.AUTH_FORBIDDEN));
        assertThat(sessions(uid)).isEmpty();
    }

    private UUID saveUser() {
        return userRepository.save(User.builder()
                .provider(OAuthProvider.KAKAO)
                .providerUserId(UUID.randomUUID().toString())
                .nickname("테스트")
                .build()).getUid();
    }

    private OAuthExchangeResponse login(UUID uid, ClientType client) {
        return tokenService.exchange(exchangeCodeStore.issue(new OAuthExchangeData(uid, client, NONCE)), NONCE);
    }

    private List<OAuthExchangeResponse> loginConcurrently(List<UUID> uids) throws Exception {
        CountDownLatch start = new CountDownLatch(1);
        try (ExecutorService executor = Executors.newFixedThreadPool(8)) {
            List<Future<OAuthExchangeResponse>> logins = uids.stream()
                    .map(uid -> executor.submit(() -> {
                        start.await();
                        return login(uid, ClientType.WEB);
                    }))
                    .toList();
            start.countDown();
            List<OAuthExchangeResponse> responses = new ArrayList<>();
            for (Future<OAuthExchangeResponse> login : logins) {
                responses.add(login.get(30, TimeUnit.SECONDS));
            }
            return responses;
        }
    }

    private void logout(String accessToken) throws Exception {
        mockMvc.perform(delete("/api/v1/auth/logout").header(HttpHeaders.AUTHORIZATION, "Bearer " + accessToken))
                .andExpect(status().isNoContent());
    }

    private void assertRefreshFails(String refreshToken) {
        assertThatThrownBy(() -> tokenService.refresh(refreshToken))
                .isInstanceOf(AuthException.class)
                .extracting("errorCode")
                .isEqualTo(ErrorCode.AUTH_REFRESH_TOKEN_NOT_FOUND);
    }

    private List<LoginSession> sessions(UUID uid) {
        return loginSessionRepository.findByUserIdOrderByExpiresAtAsc(uid);
    }

    private String tokenWithoutSessionId(UUID uid, Map<String, String> claims) {
        return token(uid, claims, Instant.now().plusSeconds(600));
    }

    private String token(UUID uid, Map<String, String> claims, Instant expiresAt) {
        return Jwts.builder()
                .subject(uid.toString())
                .claims(claims)
                .expiration(Date.from(expiresAt))
                .signWith(Keys.hmacShaKeyFor(secretKey.getBytes(StandardCharsets.UTF_8)), Jwts.SIG.HS256)
                .compact();
    }
}
