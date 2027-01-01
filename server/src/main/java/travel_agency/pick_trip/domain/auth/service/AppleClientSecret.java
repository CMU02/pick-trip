package travel_agency.pick_trip.domain.auth.service;

import com.nimbusds.jose.JOSEException;
import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.ECDSASigner;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.interfaces.ECPrivateKey;
import java.security.spec.PKCS8EncodedKeySpec;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.Date;
import java.util.stream.Stream;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;
import travel_agency.pick_trip.domain.auth.config.AppleProperties;
import travel_agency.pick_trip.gloal.error.ErrorCode;
import travel_agency.pick_trip.gloal.error.exception.AuthException;

/**
 * Apple에 보낼 client_secret을 만든다. 고정된 값이 아니라 .p8 키로 서명한 짧은 JWT다.
 * 키를 부팅이 아니라 쓸 때 읽어, 설정이 비었거나 틀려도 서버와 로그인은 그대로 동작하게 한다.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class AppleClientSecret {

    private static final Duration LIFETIME = Duration.ofMinutes(5);

    private final AppleProperties properties;

    public String create() {
        if (!Stream.of(properties.teamId(), properties.keyId(), properties.privateKey()).allMatch(StringUtils::hasText)) {
            log.error("Apple 연결 끊기 설정이 비어 있습니다 (APPLE_TEAM_ID, APPLE_KEY_ID, APPLE_PRIVATE_KEY)");
            throw new AuthException(ErrorCode.AUTH_APPLE_REVOKE_FAILED);
        }
        Instant now = Instant.now();
        JWTClaimsSet claims = new JWTClaimsSet.Builder()
                .issuer(properties.teamId())
                .subject(properties.clientId())
                .audience(AppleProperties.ISSUER)
                .issueTime(Date.from(now))
                .expirationTime(Date.from(now.plus(LIFETIME)))
                .build();
        try {
            SignedJWT jwt = new SignedJWT(
                    new JWSHeader.Builder(JWSAlgorithm.ES256).keyID(properties.keyId()).build(), claims);
            jwt.sign(new ECDSASigner(privateKey()));
            return jwt.serialize();
        } catch (GeneralSecurityException | JOSEException | IllegalArgumentException e) {
            // 예외 메시지에 키 조각이 들어갈 수 있어 종류만 남긴다.
            log.error("APPLE_PRIVATE_KEY 형식이 올바르지 않습니다 - {}", e.getClass().getSimpleName());
            throw new AuthException(ErrorCode.AUTH_APPLE_REVOKE_FAILED);
        }
    }

    private ECPrivateKey privateKey() throws GeneralSecurityException {
        // base64 명령은 줄을 나눠 출력하기도 해서, 줄바꿈이 섞인 값도 읽는다.
        String pem = new String(Base64.getMimeDecoder().decode(properties.privateKey()), StandardCharsets.UTF_8);
        byte[] der = Base64.getMimeDecoder().decode(pem.replaceAll("-----(BEGIN|END) PRIVATE KEY-----", ""));
        return (ECPrivateKey) KeyFactory.getInstance("EC").generatePrivate(new PKCS8EncodedKeySpec(der));
    }
}
