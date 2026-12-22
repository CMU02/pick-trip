package travel_agency.pick_trip.gloal.jwt;

import io.jsonwebtoken.*;
import io.jsonwebtoken.security.Keys;
import jakarta.annotation.PostConstruct;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.Date;
import java.util.UUID;

@Slf4j
@Component
public class JwtUtil {

    /** 토큰 용도 클레임. 리프레시 토큰이 액세스 토큰으로 사용되는 것을 막기 위해 넣는다. */
    public static final String CLAIM_TOKEN_TYPE = "typ";
    public static final String TOKEN_TYPE_ACCESS = "access";

    /** 어느 로그인(기기)의 토큰인지 가리키는 클레임. 값은 LoginSession 의 id 다. */
    public static final String CLAIM_SESSION_ID = "sid";

    @Value("${jwt.secret-key}")
    private String secretKey;

    @Value("${jwt.access-token-expire-time}")
    private Long accessTokenExpireTimeMs;

    @Value("${jwt.refresh-token-expire-time}")
    private Long refreshTokenExpireTimeDays;

    private SecretKey cachedKey;

    @PostConstruct
    private void init() {
        byte[] keyBytes = secretKey.getBytes(StandardCharsets.UTF_8);
        if (keyBytes.length < 32) {
            throw new IllegalStateException("jwt.secret-key는 최소 32바이트여야 합니다.");
        }
        this.cachedKey = Keys.hmacShaKeyFor(keyBytes);
    }

    public String generateAccessToken(JwtUserInfo info, UUID sessionId) {
        return generateToken(info, sessionId, TokenType.ACCESS);
    }

    public String generateRefreshToken(JwtUserInfo info, UUID sessionId) {
        return generateToken(info, sessionId, TokenType.REFRESH);
    }

    /**
     * 토큰이 속한 로그인의 id 를 읽는다.
     *
     * <p>기기별 로그인(V9) 전에 발급한 토큰에는 sid 가 없다. 그때의 행은 id 를 회원 id 와 같게 옮겼으므로
     * subject 를 그대로 쓴다.</p>
     *
     * @throws IllegalArgumentException sid 가 UUID 가 아닐 때
     */
    public static UUID sessionId(Claims claims) {
        String sessionId = claims.get(CLAIM_SESSION_ID, String.class);
        return UUID.fromString(sessionId != null ? sessionId : claims.getSubject());
    }

    public Jws<Claims> parseToken(String token) {
        return Jwts.parser()
                .verifyWith(cachedKey)
                .build()
                .parseSignedClaims(token);
    }

    private String generateToken(JwtUserInfo info, UUID sessionId, TokenType type) {
        Instant now = Instant.now();
        JwtBuilder builder = Jwts.builder()
                .subject(info.uid().toString())
                .claim(CLAIM_SESSION_ID, sessionId.toString())
                .issuedAt(Date.from(now));

        if (type == TokenType.ACCESS) {
            builder.claim(CLAIM_TOKEN_TYPE, TOKEN_TYPE_ACCESS)
                    .claim("name", info.nickname())
                    .claim("email", info.email())
                    .claim("role", info.role())
                    .expiration(Date.from(now.plus(Duration.ofMillis(accessTokenExpireTimeMs))));
        } else {
            // 발급 시각은 초 단위라, 이 값이 없으면 같은 초에 만든 토큰이 같은 문자열이 되어 교체되지 않는다.
            builder.id(UUID.randomUUID().toString())
                    .expiration(Date.from(now.plus(Duration.ofDays(refreshTokenExpireTimeDays))));
        }

        return builder.signWith(cachedKey, Jwts.SIG.HS256).compact();
    }

    enum TokenType {
        ACCESS, REFRESH
    }
}
