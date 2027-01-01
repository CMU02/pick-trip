package travel_agency.pick_trip.domain.auth.service;

import com.nimbusds.jose.jwk.source.JWKSource;
import com.nimbusds.jose.jwk.source.JWKSourceBuilder;
import com.nimbusds.jose.proc.SecurityContext;
import com.nimbusds.jose.util.DefaultResourceRetriever;
import java.net.MalformedURLException;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Duration;
import java.time.Instant;
import java.util.HexFormat;
import java.util.List;
import java.util.Objects;
import java.util.stream.Collectors;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.security.oauth2.core.OAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2TokenValidatorResult;
import org.springframework.security.oauth2.jose.jws.SignatureAlgorithm;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtAudienceValidator;
import org.springframework.security.oauth2.jwt.JwtClaimValidator;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtException;
import org.springframework.security.oauth2.jwt.JwtIssuerValidator;
import org.springframework.security.oauth2.jwt.JwtValidationException;
import org.springframework.security.oauth2.jwt.JwtValidators;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;
import travel_agency.pick_trip.domain.auth.config.AppleProperties;
import travel_agency.pick_trip.gloal.error.ErrorCode;
import travel_agency.pick_trip.gloal.error.exception.OAuthProviderException;

/** Apple 식별 토큰의 서명과 내용을 확인한다. 하나라도 틀리면 {@link ErrorCode#AUTH_PROVIDER_ERROR}로 거절한다. */
@Slf4j
@Component
public class AppleIdTokenVerifier {

    /** 만료 전이라도 오래전에 발급된 토큰은 받지 않는다. 앱은 로그인할 때마다 새로 받는다. */
    private static final Duration MAX_AGE = Duration.ofMinutes(10);

    /** Apple과 우리 서버의 시계 차이. 만료 검사의 기본 허용치와 같다. */
    private static final Duration CLOCK_SKEW = Duration.ofSeconds(60);

    private static final int CONNECT_TIMEOUT_MS = 3_000;
    private static final int READ_TIMEOUT_MS = 5_000;

    private final JwtDecoder jwtDecoder;

    public AppleIdTokenVerifier(AppleProperties properties) {
        NimbusJwtDecoder decoder = NimbusJwtDecoder.withJwkSource(publicKeys(properties.baseUrl() + "/auth/keys"))
                .jwsAlgorithm(SignatureAlgorithm.RS256)
                .build();
        decoder.setJwtValidator(JwtValidators.createDefaultWithValidators(List.of(
                new JwtIssuerValidator(AppleProperties.ISSUER),
                new JwtAudienceValidator(properties.clientId()),
                new JwtClaimValidator<Instant>("exp", Objects::nonNull),
                new JwtClaimValidator<String>("sub", StringUtils::hasText),
                issuedRecently())));
        this.jwtDecoder = decoder;
    }

    /** 앱이 로그인하며 받은 토큰. 이 로그인에서 만든 것인지 nonce로 확인한다. */
    public Jwt verifyLogin(String identityToken, String nonce) {
        Jwt jwt = verify(identityToken);
        // 문자열이 아닌 값이 와도 거절되도록 형을 바꾸지 않고 꺼낸다.
        if (!(jwt.getClaims().get("nonce") instanceof String claim)
                || !MessageDigest.isEqual(bytes(claim), bytes(sha256Hex(nonce)))) {
            log.warn("Apple 식별 토큰 거절 - nonce 불일치");
            throw new OAuthProviderException(ErrorCode.AUTH_PROVIDER_ERROR);
        }
        return jwt;
    }

    /** 서버가 Apple에서 직접 받은 토큰. 앱이 만든 nonce가 없다. */
    public Jwt verify(String idToken) {
        try {
            return jwtDecoder.decode(idToken);
        } catch (JwtException e) {
            log.warn("Apple 식별 토큰 거절 - {}", summarize(e));
            throw new OAuthProviderException(ErrorCode.AUTH_PROVIDER_ERROR);
        }
    }

    /** 공개키는 5분 동안 메모리에 두고, 그 안이라도 처음 보는 키 이름(kid)이 오면 다시 받는다. */
    private static JWKSource<SecurityContext> publicKeys(String url) {
        try {
            return JWKSourceBuilder.create(URI.create(url).toURL(), new DefaultResourceRetriever(
                            CONNECT_TIMEOUT_MS, READ_TIMEOUT_MS, JWKSourceBuilder.DEFAULT_HTTP_SIZE_LIMIT))
                    .refreshAheadCache(false)
                    // 누구나 부를 수 있는 API 라, 없는 kid 를 계속 보내도 Apple 에는 30초에 두 번까지만 묻는다.
                    .rateLimited(true)
                    .build();
        } catch (MalformedURLException e) {
            throw new IllegalStateException("apple.base-url 이 올바르지 않습니다", e);
        }
    }

    private static OAuth2TokenValidator<Jwt> issuedRecently() {
        OAuth2Error error = new OAuth2Error("invalid_token", "The iat claim is not recent", null);
        return jwt -> {
            Instant issuedAt = jwt.getIssuedAt();
            Instant now = Instant.now();
            // iat가 없는 토큰은 디코더가 exp로 채우므로, 미래 시각을 막는 조건에서 함께 걸린다.
            boolean recent = issuedAt != null
                    && !issuedAt.isBefore(now.minus(MAX_AGE))
                    && !issuedAt.isAfter(now.plus(CLOCK_SKEW));
            return recent ? OAuth2TokenValidatorResult.success() : OAuth2TokenValidatorResult.failure(error);
        };
    }

    /** 검증 실패는 어느 검사에서 걸렸는지만 남긴다. 그 밖의 메시지에는 토큰 조각이 들어갈 수 있어 예외 종류만 남긴다. */
    private static String summarize(JwtException e) {
        if (e instanceof JwtValidationException validation) {
            return validation.getErrors().stream().map(OAuth2Error::getDescription).collect(Collectors.joining(", "));
        }
        return e.getClass().getSimpleName()
                + (e.getCause() == null ? "" : "(" + e.getCause().getClass().getSimpleName() + ")");
    }

    private static String sha256Hex(String value) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes(value)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    private static byte[] bytes(String value) {
        return value.getBytes(StandardCharsets.UTF_8);
    }
}
