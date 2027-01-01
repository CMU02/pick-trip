package travel_agency.pick_trip.domain.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import static travel_agency.pick_trip.domain.auth.FakeAppleServer.CLIENT_ID;
import static travel_agency.pick_trip.domain.auth.FakeAppleServer.NONCE;

import com.nimbusds.jose.crypto.ECDSAVerifier;
import com.nimbusds.jwt.SignedJWT;
import com.zaxxer.hikari.HikariDataSource;
import java.nio.charset.StandardCharsets;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.NoSuchAlgorithmException;
import java.security.interfaces.ECPublicKey;
import java.util.ArrayList;
import java.util.Base64;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.stream.Stream;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.mysql.MySQLContainer;
import tools.jackson.databind.ObjectMapper;
import travel_agency.pick_trip.domain.auth.entity.ClientType;
import travel_agency.pick_trip.domain.auth.entity.LoginSession;
import travel_agency.pick_trip.domain.auth.repository.LoginSessionRepository;
import travel_agency.pick_trip.domain.auth.service.TokenService;
import travel_agency.pick_trip.domain.user.entity.OAuthProvider;
import travel_agency.pick_trip.domain.user.entity.User;
import travel_agency.pick_trip.domain.user.repository.UserRepository;
import travel_agency.pick_trip.domain.user.service.UserService;

/** Apple 로그인과 연결 끊기를 실제 MySQL, 보안 필터, 로컬 대역 서버로 검증한다. 실제 Apple 서버는 부르지 않는다. */
@DisplayName("Apple 로그인")
@SpringBootTest
@AutoConfigureMockMvc
@Testcontainers
@ExtendWith(OutputCaptureExtension.class)
class AppleLoginFlowTest {

    private static final String LOGIN = "/api/v1/auth/apple";
    private static final String REVOKE = "/api/v1/users/me/apple/revoke";
    private static final String TEAM_ID = "TEAM123456";
    private static final String KEY_ID = "KEY1234567";
    private static final String CODE = "secret-authorization-code";
    private static final String APPLE_REFRESH_TOKEN = "secret-apple-refresh-token";
    private static final KeyPair KEY_PAIR = ecKeyPair();
    private static final FakeAppleServer APPLE = new FakeAppleServer();

    @Container
    @ServiceConnection
    static final MySQLContainer MYSQL = new MySQLContainer("mysql:8.4");

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private UserRepository userRepository;
    @Autowired private UserService userService;
    @Autowired private TokenService tokenService;
    @Autowired private LoginSessionRepository loginSessionRepository;
    @Autowired private PlatformTransactionManager transactionManager;
    @Autowired private HikariDataSource dataSource;

    /** 시험마다 다른 Apple 계정을 쓴다. */
    private final String subject = UUID.randomUUID().toString();

    @DynamicPropertySource
    static void appleProperties(DynamicPropertyRegistry registry) {
        registry.add("apple.base-url", APPLE::baseUrl);
        registry.add("apple.client-id", () -> CLIENT_ID);
        registry.add("apple.team-id", () -> TEAM_ID);
        registry.add("apple.key-id", () -> KEY_ID);
        registry.add("apple.private-key", AppleLoginFlowTest::encodedP8);
    }

    @BeforeEach
    void setUp() {
        APPLE.reset();
    }

    @AfterAll
    static void tearDown() {
        APPLE.close();
    }

    @Nested
    @DisplayName("로그인")
    class Login {

        @Test
        @DisplayName("회원이 없으면 저장하지 않고 404로 알린 뒤, 같은 토큰으로 가입 의사를 보내면 회원을 만든다.")
        void asksBeforeCreatingAccount() throws Exception {
            // given
            String token = APPLE.identityToken(subject, claims -> claims.claim("email", "token@example.com"));

            // when / then: createAccount 를 보내지 않으면 false 다
            mockMvc.perform(post(LOGIN).contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(Map.of("identityToken", token, "nonce", NONCE))))
                    .andExpect(status().isNotFound())
                    .andExpect(jsonPath("$.code").value("AUTH_APPLE_ACCOUNT_NOT_FOUND"))
                    .andExpect(jsonPath("$.traceId").isNotEmpty());
            assertThat(findUser()).isNull();

            // when
            Map<String, Object> body = body(token, "  홍길동 ", true);
            body.put("email", "forged@example.com");
            MockHttpServletResponse response = login(body);

            // then
            assertThat(response.getStatus()).isEqualTo(200);
            assertThat(json(response)).containsOnlyKeys("accessToken", "refreshToken");
            User user = findUser();
            assertThat(user.getNickname()).isEqualTo("홍길동");
            assertThat(user.getEmail()).isEqualTo("token@example.com");
            assertThat(user.getProfileImageUrl()).isNull();
            assertThat(loginSessionRepository.findByUserIdOrderByExpiresAtAsc(user.getUid()))
                    .extracting(LoginSession::getClient).containsExactly(ClientType.APP);
            mockMvc.perform(get("/api/v1/users/me")
                            .header(HttpHeaders.AUTHORIZATION, "Bearer " + json(response).get("accessToken")))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.provider").value("APPLE"));
            assertThat(tokenService.refresh(json(response).get("refreshToken")).accessToken()).isNotBlank();
        }

        @Test
        @DisplayName("이름이 없는 새 회원은 여행자로 저장한다.")
        void createsAccountWithoutName() throws Exception {
            // when
            login(body(APPLE.identityToken(subject), null, true));

            // then
            assertThat(findUser().getNickname()).isEqualTo("여행자");
            assertThat(findUser().getEmail()).isNull();
        }

        @Test
        @DisplayName("이모지가 섞인 긴 이름도 50자로 잘라 저장한다.")
        void createsAccountWithLongName() throws Exception {
            // when
            MockHttpServletResponse response = login(body(APPLE.identityToken(subject), "😀".repeat(60), true));

            // then
            assertThat(response.getStatus()).isEqualTo(200);
            assertThat(findUser().getNickname()).isEqualTo("😀".repeat(50));
        }

        @ParameterizedTest
        @CsvSource(textBlock = """
                , false
                '', true
                바꾼 이름, true
                """)
        @DisplayName("다시 로그인하면 이름이 비었든 왔든 저장된 이름과 이메일을 그대로 둔다.")
        void keepsSavedProfileOnLoginAgain(String fullName, boolean createAccount) throws Exception {
            // given
            login(body(APPLE.identityToken(subject, claims -> claims.claim("email", "first@example.com")),
                    "처음 이름", true));

            // when
            MockHttpServletResponse response = login(body(
                    APPLE.identityToken(subject, claims -> claims.claim("email", "second@example.com")),
                    fullName, createAccount));

            // then
            assertThat(response.getStatus()).isEqualTo(200);
            assertThat(findUser().getNickname()).isEqualTo("처음 이름");
            assertThat(findUser().getEmail()).isEqualTo("first@example.com");
        }

        @Test
        @DisplayName("탈퇴 유예 중인 회원은 가입 의사를 묻지 않고 복구해 로그인시킨다.")
        void restoresWithdrawnUser() throws Exception {
            // given
            login(body(APPLE.identityToken(subject), "복구", true));
            UUID uid = findUser().getUid();
            userService.withdraw(uid);

            // when
            MockHttpServletResponse response = login(body(APPLE.identityToken(subject), null, false));

            // then
            assertThat(response.getStatus()).isEqualTo(200);
            assertThat(findUser()).satisfies(user -> {
                assertThat(user.getUid()).isEqualTo(uid);
                assertThat(user.isDeleted()).isFalse();
                assertThat(user.getDeletedAt()).isNull();
                assertThat(user.getNickname()).isEqualTo("복구");
            });
        }

        @Test
        @DisplayName("토큰이 잘못되면 가입 의사가 있어도 401이고 회원을 만들지 않는다.")
        void rejectsInvalidToken() throws Exception {
            // given
            String token = FakeAppleServer.sign(FakeAppleServer.newKey(APPLE.key().getKeyID()),
                    FakeAppleServer.claims(subject, claims -> { }));

            // when
            MockHttpServletResponse response = login(body(token, "이름", true));

            // then
            assertThat(response.getStatus()).isEqualTo(401);
            assertThat(json(response)).containsEntry("code", "AUTH_PROVIDER_ERROR");
            assertThat(findUser()).isNull();
        }

        @ParameterizedTest
        @ValueSource(strings = {"identityToken", "nonce"})
        @DisplayName("필수 값이 비면 400을 반환한다.")
        void rejectsMissingField(String field) throws Exception {
            // given
            Map<String, Object> body = body(APPLE.identityToken(subject), null, true);
            body.put(field, " ");

            // when / then
            assertThat(login(body).getStatus()).isEqualTo(400);
        }

        @Test
        @DisplayName("같은 계정으로 가입 요청이 동시에 와도 모두 성공하고 회원은 하나만 생긴다.")
        void concurrentSignUpsCreateOneUser() throws Exception {
            // given
            Map<String, Object> body = body(APPLE.identityToken(subject), "동시", true);
            CountDownLatch start = new CountDownLatch(1);

            // when
            List<Integer> statuses = new ArrayList<>();
            try (ExecutorService executor = Executors.newFixedThreadPool(8)) {
                List<Future<Integer>> logins = Stream.generate(() -> executor.submit(() -> {
                    start.await();
                    return login(body).getStatus();
                })).limit(8).toList();
                start.countDown();
                for (Future<Integer> login : logins) {
                    statuses.add(login.get(30, TimeUnit.SECONDS));
                }
            }

            // then
            assertThat(statuses).hasSize(8).containsOnly(200);
            assertThat(loginSessionRepository.findByUserIdOrderByExpiresAtAsc(findUser().getUid())).hasSize(5);
        }

        @Test
        @DisplayName("먼저 온 가입 요청이 저장을 마치면, 뒤에 온 요청은 유니크 충돌 뒤 그 회원으로 로그인한다.")
        void signUpThatLosesRaceLogsInToSavedUser() throws Exception {
            // given
            Map<String, Object> body = body(APPLE.identityToken(subject), "나중", true);
            CompletableFuture<MockHttpServletResponse> later = new TransactionTemplate(transactionManager)
                    .execute(transaction -> {
                        userRepository.saveAndFlush(User.builder().provider(OAuthProvider.APPLE)
                                .providerUserId(subject).nickname("먼저").build());
                        CompletableFuture<MockHttpServletResponse> login =
                                CompletableFuture.supplyAsync(() -> loginUnchecked(body));
                        assertThatThrownBy(() -> login.get(1, TimeUnit.SECONDS)).isInstanceOf(TimeoutException.class);
                        return login;
                    });

            // when / then
            assertThat(later.get(10, TimeUnit.SECONDS).getStatus()).isEqualTo(200);
            assertThat(findUser().getNickname()).isEqualTo("먼저");
        }

        private MockHttpServletResponse loginUnchecked(Map<String, Object> body) {
            try {
                return login(body);
            } catch (Exception e) {
                throw new IllegalStateException(e);
            }
        }
    }

    @Nested
    @DisplayName("연결 끊기")
    class Revoke {

        @Test
        @DisplayName("코드를 토큰으로 바꿔 본인 계정인지 확인하고 연결을 끊는다.")
        void revokesOwnAccount() throws Exception {
            // given
            String accessToken = accessToken();
            givenTokenReply(subject);

            // when
            MockHttpServletResponse response = revoke(accessToken);

            // then
            assertThat(response.getStatus()).isEqualTo(204);
            Map<String, String> exchange = APPLE.received("/auth/token").getFirst().form();
            assertThat(exchange).containsOnlyKeys("client_id", "client_secret", "code", "grant_type")
                    .containsEntry("client_id", CLIENT_ID)
                    .containsEntry("code", CODE)
                    .containsEntry("grant_type", "authorization_code");
            SignedJWT clientSecret = SignedJWT.parse(exchange.get("client_secret"));
            assertThat(clientSecret.verify(new ECDSAVerifier((ECPublicKey) KEY_PAIR.getPublic()))).isTrue();
            assertThat(clientSecret.getHeader().getKeyID()).isEqualTo(KEY_ID);
            assertThat(clientSecret.getJWTClaimsSet().getIssuer()).isEqualTo(TEAM_ID);
            assertThat(APPLE.received("/auth/revoke")).singleElement().satisfies(request ->
                    assertThat(request.form()).containsOnlyKeys(
                                    "client_id", "client_secret", "token", "token_type_hint")
                            .containsEntry("client_id", CLIENT_ID)
                            .containsEntry("token", APPLE_REFRESH_TOKEN)
                            .containsEntry("token_type_hint", "refresh_token"));
        }

        @Test
        @DisplayName("다른 Apple 계정의 코드면 502이고 연결을 끊지 않는다.")
        void rejectsCodeOfOtherAccount() throws Exception {
            // given
            String accessToken = accessToken();
            givenTokenReply("other-apple-account");

            // when / then
            assertRevokeFails(accessToken);
            assertThat(APPLE.received("/auth/revoke")).isEmpty();
        }

        @Test
        @DisplayName("코드를 바꾼 응답의 식별 토큰도 서명을 확인한다.")
        void rejectsForgedIdTokenFromExchange() throws Exception {
            // given
            String accessToken = accessToken();
            givenTokenReply(APPLE_REFRESH_TOKEN, FakeAppleServer.sign(
                    FakeAppleServer.newKey(APPLE.key().getKeyID()), FakeAppleServer.claims(subject, claims -> { })));

            // when / then
            assertRevokeFails(accessToken);
            assertThat(APPLE.received("/auth/revoke")).isEmpty();
        }

        @ParameterizedTest
        @ValueSource(strings = {"{}", "", "not json"})
        @DisplayName("코드를 바꾼 응답에 토큰이 없으면 502를 반환한다.")
        void failsWithoutTokens(String reply) throws Exception {
            // given
            String accessToken = accessToken();
            APPLE.reply("/auth/token", 200, reply);

            // when / then
            assertRevokeFails(accessToken);
            assertThat(APPLE.received("/auth/revoke")).isEmpty();
        }

        @Test
        @DisplayName("리프레시 토큰이 빠진 응답이면 502를 반환한다.")
        void failsWithoutRefreshToken() throws Exception {
            // given
            String accessToken = accessToken();
            APPLE.reply("/auth/token", 200, objectMapper.writeValueAsString(
                    Map.of("id_token", APPLE.identityToken(subject))));

            // when / then
            assertRevokeFails(accessToken);
            assertThat(APPLE.received("/auth/revoke")).isEmpty();
        }

        @ParameterizedTest
        @CsvSource({"/auth/token,400", "/auth/token,500", "/auth/revoke,400", "/auth/revoke,500"})
        @DisplayName("Apple이 오류를 주면 다시 보내지 않고 502를 반환한다.")
        void failsWhenAppleFails(String path, int status) throws Exception {
            // given
            String accessToken = accessToken();
            givenTokenReply(subject);
            APPLE.reply(path, status, "{\"error\":\"invalid_grant\"}");

            // when / then
            assertRevokeFails(accessToken);
            assertThat(APPLE.received(path)).hasSize(1);
        }

        @ParameterizedTest
        @ValueSource(strings = {"/auth/token", "/auth/revoke"})
        @DisplayName("Apple이 5초 안에 답하지 않으면 502를 반환한다.")
        void failsWhenAppleTimesOut(String path) throws Exception {
            // given
            String accessToken = accessToken();
            givenTokenReply(subject);
            APPLE.replyTooSlowly(path);

            // when / then
            assertRevokeFails(accessToken);
            assertThat(APPLE.received(path)).hasSize(1);
        }

        @Test
        @DisplayName("Apple로 가입하지 않은 회원이면 Apple에 묻지 않고 502를 반환한다.")
        void rejectsOtherProvider() throws Exception {
            // given
            UUID uid = userRepository.save(User.builder().provider(OAuthProvider.KAKAO)
                    .providerUserId(subject).nickname("카카오").build()).getUid();
            givenTokenReply(subject);

            // when / then
            assertRevokeFails(tokenService.login(uid, ClientType.APP).accessToken());
            assertThat(APPLE.received("/auth/token")).isEmpty();
        }

        @Test
        @DisplayName("로그인하지 않으면 401을 반환한다.")
        void requiresLogin() throws Exception {
            mockMvc.perform(post(REVOKE).contentType(MediaType.APPLICATION_JSON)
                            .content("{\"authorizationCode\":\"code\"}"))
                    .andExpect(status().isUnauthorized())
                    .andExpect(jsonPath("$.code").value("AUTH_REQUIRED"));
        }

        @Test
        @DisplayName("코드가 비면 400을 반환한다.")
        void rejectsBlankCode() throws Exception {
            mockMvc.perform(post(REVOKE).contentType(MediaType.APPLICATION_JSON)
                            .header(HttpHeaders.AUTHORIZATION, "Bearer " + accessToken())
                            .content("{\"authorizationCode\":\" \"}"))
                    .andExpect(status().isBadRequest());
        }
    }

    @Test
    @DisplayName("Apple의 답을 기다리는 동안 DB 연결을 쥐고 있지 않다.")
    void releasesConnectionWhileWaitingForApple() throws Exception {
        // given
        List<Integer> active = new CopyOnWriteArrayList<>();
        APPLE.onRequest(() -> active.add(dataSource.getHikariPoolMXBean().getActiveConnections()));
        // 키를 바꿔 로그인 때 공개키를 반드시 다시 받게 한다.
        APPLE.rotateKey(UUID.randomUUID().toString());

        // when
        String accessToken = accessToken();
        givenTokenReply(subject);
        revoke(accessToken);

        // then: 공개키, 코드 교환, 연결 끊기
        assertThat(active).containsExactly(0, 0, 0);
    }

    @Test
    @DisplayName("성공하든 실패하든 토큰, nonce, 코드, 이메일, 이름을 로그에 남기지 않는다.")
    void doesNotLogSecrets(CapturedOutput output) throws Exception {
        // given
        String email = "leak-check@example.com";
        String token = APPLE.identityToken(subject, claims -> claims.claim("email", email));
        String expired = APPLE.identityToken(subject, claims -> claims.audience("other").claim("email", email));
        String idToken = APPLE.identityToken(subject, claims -> claims.claim("email", email));

        // when
        login(body(expired, "비밀이름", true));
        login(body("broken." + token, "비밀이름", true));
        login(body(token, "비밀이름", false));
        String accessToken = json(login(body(token, "비밀이름", true))).get("accessToken");
        givenTokenReply(APPLE_REFRESH_TOKEN, idToken);
        revoke(accessToken);
        APPLE.reply("/auth/token", 400, "{\"error\":\"invalid_grant\",\"echo\":\"" + CODE + "\"}");
        revoke(accessToken);

        // then
        assertThat(output.getAll()).contains("AUTH_PROVIDER_ERROR", "AUTH_APPLE_REVOKE_FAILED")
                .doesNotContain(token, expired, idToken, NONCE, FakeAppleServer.sha256(NONCE), email, "비밀이름",
                        CODE, APPLE_REFRESH_TOKEN, accessToken, encodedP8());
    }

    private User findUser() {
        return userRepository.findByProviderAndProviderUserId(OAuthProvider.APPLE, subject).orElse(null);
    }

    private String accessToken() throws Exception {
        return json(login(body(APPLE.identityToken(subject), "이름", true))).get("accessToken");
    }

    private static Map<String, Object> body(String token, String fullName, boolean createAccount) {
        Map<String, Object> body = new HashMap<>();
        body.put("identityToken", token);
        body.put("nonce", NONCE);
        body.put("fullName", fullName);
        body.put("createAccount", createAccount);
        return body;
    }

    private MockHttpServletResponse login(Map<String, Object> body) throws Exception {
        return mockMvc.perform(post(LOGIN).contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(body))).andReturn().getResponse();
    }

    private MockHttpServletResponse revoke(String accessToken) throws Exception {
        return mockMvc.perform(post(REVOKE).contentType(MediaType.APPLICATION_JSON)
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + accessToken)
                .content(objectMapper.writeValueAsString(Map.of("authorizationCode", CODE)))).andReturn().getResponse();
    }

    private void assertRevokeFails(String accessToken) throws Exception {
        MockHttpServletResponse response = revoke(accessToken);
        assertThat(response.getStatus()).isEqualTo(502);
        assertThat(json(response)).containsEntry("code", "AUTH_APPLE_REVOKE_FAILED");
    }

    private void givenTokenReply(String tokenSubject) {
        // 코드 교환으로 받는 식별 토큰에는 앱이 만든 nonce 가 없다.
        givenTokenReply(APPLE_REFRESH_TOKEN, APPLE.identityToken(tokenSubject, claims -> claims.claim("nonce", null)));
    }

    private void givenTokenReply(String refreshToken, String idToken) {
        APPLE.reply("/auth/token", 200, objectMapper.writeValueAsString(Map.of(
                "access_token", "secret-apple-access-token", "token_type", "Bearer", "expires_in", 3600,
                "refresh_token", refreshToken, "id_token", idToken)));
    }

    @SuppressWarnings("unchecked")
    private Map<String, String> json(MockHttpServletResponse response) throws Exception {
        return objectMapper.readValue(response.getContentAsString(StandardCharsets.UTF_8), Map.class);
    }

    private static KeyPair ecKeyPair() {
        try {
            KeyPairGenerator generator = KeyPairGenerator.getInstance("EC");
            generator.initialize(256);
            return generator.generateKeyPair();
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    private static String encodedP8() {
        String pem = "-----BEGIN PRIVATE KEY-----\n"
                + Base64.getMimeEncoder().encodeToString(KEY_PAIR.getPrivate().getEncoded())
                + "\n-----END PRIVATE KEY-----\n";
        return Base64.getEncoder().encodeToString(pem.getBytes(StandardCharsets.UTF_8));
    }
}
