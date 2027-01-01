package travel_agency.pick_trip.domain.auth.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.crypto.ECDSAVerifier;
import com.nimbusds.jwt.SignedJWT;
import java.nio.charset.StandardCharsets;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.interfaces.ECPublicKey;
import java.security.spec.ECGenParameterSpec;
import java.time.Duration;
import java.util.Base64;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import travel_agency.pick_trip.domain.auth.config.AppleProperties;
import travel_agency.pick_trip.gloal.error.ErrorCode;
import travel_agency.pick_trip.gloal.error.exception.AuthException;

@DisplayName("AppleClientSecret")
class AppleClientSecretTest {

    private static final String CLIENT_ID = "com.example.picktrip";

    @Test
    @DisplayName("팀 ID와 키 ID를 담아 .p8 키로 ES256 서명하고, 짧게 만료시킨다.")
    void signsWithPrivateKey() throws Exception {
        // given
        KeyPair keyPair = ecKeyPair("secp256r1");

        // when
        SignedJWT secret = SignedJWT.parse(clientSecret("TEAM", "KEY", encodedP8(keyPair)).create());

        // then
        assertThat(secret.verify(new ECDSAVerifier((ECPublicKey) keyPair.getPublic()))).isTrue();
        assertThat(secret.getHeader().getAlgorithm()).isEqualTo(JWSAlgorithm.ES256);
        assertThat(secret.getHeader().getKeyID()).isEqualTo("KEY");
        Map<String, Object> payload = secret.getPayload().toJSONObject();
        assertThat(payload).containsOnlyKeys("iss", "sub", "aud", "iat", "exp")
                .containsEntry("iss", "TEAM")
                .containsEntry("sub", CLIENT_ID)
                // Apple 문서의 예시처럼 배열이 아니라 문자열이어야 한다.
                .containsEntry("aud", "https://appleid.apple.com");
        assertThat(Duration.ofSeconds((Long) payload.get("exp") - (Long) payload.get("iat")))
                .isBetween(Duration.ofMinutes(1), Duration.ofMinutes(10));
    }

    @Test
    @DisplayName("base64 명령이 줄을 나눠 출력한 값도 읽는다.")
    void readsWrappedBase64() throws Exception {
        // given
        KeyPair keyPair = ecKeyPair("secp256r1");
        String wrapped = encodedP8(keyPair).replaceAll("(.{76})", "$1\n") + "\n";

        // when
        SignedJWT secret = SignedJWT.parse(clientSecret("TEAM", "KEY", wrapped).create());

        // then
        assertThat(secret.verify(new ECDSAVerifier((ECPublicKey) keyPair.getPublic()))).isTrue();
    }

    @ParameterizedTest
    @CsvSource(textBlock = """
            '', KEY, valid
            TEAM, '', valid
            TEAM, KEY, ''
            TEAM, KEY, not base64!!
            TEAM, KEY, bm90IGEga2V5
            """)
    @DisplayName("설정이 비었거나 키 형식이 틀리면 연결 끊기 실패로 알린다.")
    void failsWithoutValidSettings(String teamId, String keyId, String privateKey) throws Exception {
        // given
        String key = "valid".equals(privateKey) ? encodedP8(ecKeyPair("secp256r1")) : privateKey;

        // when / then
        assertFails(clientSecret(teamId, keyId, key));
    }

    @Test
    @DisplayName("ES256에 쓸 수 없는 곡선의 키도 연결 끊기 실패로 알린다.")
    void failsWithOtherCurve() throws Exception {
        assertFails(clientSecret("TEAM", "KEY", encodedP8(ecKeyPair("secp384r1"))));
    }

    @Test
    @DisplayName("설정이 아예 없어도(null) 객체는 만들어지고 쓸 때만 실패한다.")
    void failsOnlyWhenUsed() {
        assertFails(clientSecret(null, null, null));
    }

    private static void assertFails(AppleClientSecret clientSecret) {
        assertThatThrownBy(clientSecret::create)
                .isInstanceOf(AuthException.class)
                .extracting("errorCode")
                .isEqualTo(ErrorCode.AUTH_APPLE_REVOKE_FAILED);
    }

    private static AppleClientSecret clientSecret(String teamId, String keyId, String privateKey) {
        return new AppleClientSecret(new AppleProperties("http://localhost", CLIENT_ID, teamId, keyId, privateKey));
    }

    private static KeyPair ecKeyPair(String curve) throws Exception {
        KeyPairGenerator generator = KeyPairGenerator.getInstance("EC");
        generator.initialize(new ECGenParameterSpec(curve));
        return generator.generateKeyPair();
    }

    /** .p8 파일 전체를 base64 한 줄로 만든 값. */
    static String encodedP8(KeyPair keyPair) {
        String pem = "-----BEGIN PRIVATE KEY-----\n"
                + Base64.getMimeEncoder(64, new byte[] {'\n'}).encodeToString(keyPair.getPrivate().getEncoded())
                + "\n-----END PRIVATE KEY-----\n";
        return Base64.getEncoder().encodeToString(pem.getBytes(StandardCharsets.UTF_8));
    }
}
