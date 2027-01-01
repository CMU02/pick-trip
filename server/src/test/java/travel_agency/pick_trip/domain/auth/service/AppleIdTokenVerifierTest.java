package travel_agency.pick_trip.domain.auth.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static travel_agency.pick_trip.domain.auth.FakeAppleServer.CLIENT_ID;
import static travel_agency.pick_trip.domain.auth.FakeAppleServer.NONCE;
import static travel_agency.pick_trip.domain.auth.FakeAppleServer.sha256;

import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.MACSigner;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.PlainJWT;
import com.nimbusds.jwt.SignedJWT;
import java.time.Duration;
import java.time.Instant;
import java.util.Date;
import java.util.List;
import java.util.function.Consumer;
import java.util.stream.Stream;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.security.oauth2.jwt.Jwt;
import travel_agency.pick_trip.domain.auth.FakeAppleServer;
import travel_agency.pick_trip.domain.auth.config.AppleProperties;
import travel_agency.pick_trip.gloal.error.ErrorCode;
import travel_agency.pick_trip.gloal.error.exception.OAuthProviderException;

@DisplayName("AppleIdTokenVerifier")
class AppleIdTokenVerifierTest {

    private static final String SUBJECT = "000123.abc.0456";

    private FakeAppleServer apple;
    private AppleIdTokenVerifier verifier;

    @BeforeEach
    void setUp() {
        apple = new FakeAppleServer();
        verifier = new AppleIdTokenVerifier(new AppleProperties(apple.baseUrl(), CLIENT_ID, "", "", ""));
    }

    @AfterEach
    void tearDown() {
        apple.close();
    }

    @Test
    @DisplayName("Apple이 서명했고 클레임이 모두 맞으면 토큰 내용을 돌려준다.")
    void acceptsValidToken() {
        // given
        String token = apple.identityToken(SUBJECT, claims -> claims.claim("email", "user@example.com"));

        // when
        Jwt jwt = verifier.verifyLogin(token, NONCE);

        // then
        assertThat(jwt.getSubject()).isEqualTo(SUBJECT);
        assertThat(jwt.getClaimAsString("email")).isEqualTo("user@example.com");
    }

    @Test
    @DisplayName("같은 키 이름으로 다른 키가 서명한 토큰은 거절한다.")
    void rejectsForgedSignature() {
        // given
        String forged = FakeAppleServer.sign(FakeAppleServer.newKey(apple.key().getKeyID()),
                FakeAppleServer.claims(SUBJECT, claims -> { }));

        // when / then
        assertRejected(forged, NONCE);
    }

    @Test
    @DisplayName("서명 뒤에 내용을 바꾼 토큰은 거절한다.")
    void rejectsTamperedPayload() {
        // given
        String[] original = apple.identityToken(SUBJECT).split("\\.");
        String[] other = apple.identityToken("someone-else").split("\\.");

        // when / then
        assertRejected(original[0] + "." + other[1] + "." + original[2], NONCE);
    }

    @Test
    @DisplayName("서명이 없는(alg none) 토큰은 거절한다.")
    void rejectsUnsignedToken() {
        assertRejected(new PlainJWT(FakeAppleServer.claims(SUBJECT, claims -> { })).serialize(), NONCE);
    }

    @Test
    @DisplayName("공개키를 비밀키처럼 써서 HS256으로 서명한 토큰은 거절한다.")
    void rejectsHs256SignedWithPublicKey() throws Exception {
        // given
        SignedJWT jwt = new SignedJWT(
                new JWSHeader.Builder(JWSAlgorithm.HS256).keyID(apple.key().getKeyID()).build(),
                FakeAppleServer.claims(SUBJECT, claims -> { }));
        jwt.sign(new MACSigner(apple.key().toRSAPublicKey().getEncoded()));

        // when / then
        assertRejected(jwt.serialize(), NONCE);
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("wrongClaims")
    @DisplayName("클레임이 하나라도 틀리면 거절한다.")
    void rejectsWrongClaim(String description, Consumer<JWTClaimsSet.Builder> change) {
        assertRejected(apple.identityToken(SUBJECT, change), NONCE);
    }

    static Stream<Arguments> wrongClaims() {
        return Stream.of(
                claim("다른 앱의 토큰", claims -> claims.audience("com.example.other")),
                claim("대상 앱 없음", claims -> claims.audience((String) null)),
                claim("다른 발급자", claims -> claims.issuer("https://accounts.google.com")),
                claim("발급자 없음", claims -> claims.issuer(null)),
                claim("만료됨", claims -> claims.expirationTime(fromNow(Duration.ofMinutes(-2)))),
                claim("만료 시각 없음", claims -> claims.expirationTime(null)),
                claim("10분보다 오래전에 발급됨", claims -> claims.issueTime(fromNow(Duration.ofMinutes(-11)))),
                claim("발급 시각이 미래", claims -> claims.issueTime(fromNow(Duration.ofMinutes(5)))),
                claim("발급 시각 없음", claims -> claims.issueTime(null)),
                claim("다른 nonce", claims -> claims.claim("nonce", sha256("other"))),
                claim("해시하지 않은 nonce", claims -> claims.claim("nonce", NONCE)),
                claim("대문자 hex nonce", claims -> claims.claim("nonce", sha256(NONCE).toUpperCase())),
                claim("nonce 없음", claims -> claims.claim("nonce", null)),
                claim("문자열이 아닌 nonce", claims -> claims.claim("nonce", List.of(sha256(NONCE)))),
                claim("회원 식별자 없음", claims -> claims.subject(null)),
                claim("빈 회원 식별자", claims -> claims.subject(" ")));
    }

    @Test
    @DisplayName("발급된 지 9분 된 토큰은 받는다.")
    void acceptsTokenIssuedWithinTenMinutes() {
        // given
        String token = apple.identityToken(SUBJECT, claims -> claims.issueTime(fromNow(Duration.ofMinutes(-9))));

        // when / then
        assertThat(verifier.verifyLogin(token, NONCE).getSubject()).isEqualTo(SUBJECT);
    }

    @Test
    @DisplayName("앱 번들 ID가 비어 있어도 객체는 만들어지고 토큰만 거절한다.")
    void rejectsEverythingWithoutClientId() {
        // given
        verifier = new AppleIdTokenVerifier(new AppleProperties(apple.baseUrl(), "", "", "", ""));

        // when / then
        assertRejected(apple.identityToken(SUBJECT), NONCE);
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "not-a-token", "a.b.c"})
    @DisplayName("토큰 형식이 아니면 거절한다.")
    void rejectsMalformedToken(String token) {
        assertRejected(token, NONCE);
    }

    @Test
    @DisplayName("처음 보는 키 이름이면 공개키를 다시 받아 검증한다.")
    void refetchesKeysForUnknownKeyId() {
        // given
        verifier.verifyLogin(apple.identityToken(SUBJECT), NONCE);
        verifier.verifyLogin(apple.identityToken(SUBJECT), NONCE);
        assertThat(apple.received("/auth/keys")).hasSize(1);
        apple.rotateKey("key-2");

        // when
        Jwt jwt = verifier.verifyLogin(apple.identityToken(SUBJECT), NONCE);

        // then
        assertThat(jwt.getSubject()).isEqualTo(SUBJECT);
        assertThat(apple.received("/auth/keys")).hasSize(2);
    }

    @Test
    @DisplayName("없는 키 이름을 계속 보내도 공개키를 거듭 요청하지 않고, 아는 키의 토큰은 그대로 받는다.")
    void limitsKeyRequestsForUnknownKeyId() {
        // given
        String valid = apple.identityToken(SUBJECT);
        verifier.verifyLogin(valid, NONCE);
        apple.rotateKey("unknown");
        String unknown = apple.identityToken(SUBJECT);
        apple.failKeys(500);

        // when
        for (int i = 0; i < 10; i++) {
            assertRejected(unknown, NONCE);
        }

        // then
        assertThat(apple.received("/auth/keys").size()).isLessThanOrEqualTo(3);
        assertThat(verifier.verifyLogin(valid, NONCE).getSubject()).isEqualTo(SUBJECT);
    }

    @Test
    @DisplayName("공개키 서버가 오류를 주면 거절하고, 회복되면 다시 받는다.")
    void rejectsWhenKeyServerFails() {
        // given
        apple.failKeys(500);
        String token = apple.identityToken(SUBJECT);

        // when / then
        assertRejected(token, NONCE);
        apple.reset();
        assertThat(verifier.verifyLogin(token, NONCE).getSubject()).isEqualTo(SUBJECT);
    }

    @Test
    @DisplayName("공개키 서버가 5초 안에 답하지 않으면 거절한다.")
    void rejectsWhenKeyServerTimesOut() {
        // given
        apple.delayKeys();

        // when / then
        assertRejected(apple.identityToken(SUBJECT), NONCE);
    }

    private void assertRejected(String token, String nonce) {
        assertThatThrownBy(() -> verifier.verifyLogin(token, nonce))
                .isInstanceOf(OAuthProviderException.class)
                .extracting("errorCode")
                .isEqualTo(ErrorCode.AUTH_PROVIDER_ERROR);
    }

    private static Arguments claim(String description, Consumer<JWTClaimsSet.Builder> change) {
        return Arguments.of(description, change);
    }

    private static Date fromNow(Duration offset) {
        return Date.from(Instant.now().plus(offset));
    }
}
