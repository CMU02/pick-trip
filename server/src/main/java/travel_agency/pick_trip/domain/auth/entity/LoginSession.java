package travel_agency.pick_trip.domain.auth.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;
import java.util.UUID;

/** 로그인(기기) 하나. 회원은 여러 개를 가질 수 있고 토큰 교체와 로그아웃은 행마다 따로 이뤄진다 (ADR 0027). */
@Getter
@Entity
@Table(name = "login_sessions", indexes = @Index(name = "idx_login_sessions_user_id", columnList = "user_id"))
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class LoginSession {

    // 토큰의 sid 클레임과 같다. 토큰을 만들 때 필요하므로 저장 전에 정한다.
    @Id
    @Column(nullable = false, updatable = false)
    private UUID id;

    @Column(nullable = false, updatable = false)
    private UUID userId;

    // refresh_tokens 에서 옮긴 행은 어디서 로그인했는지 알 수 없어 비어 있다.
    @Enumerated(EnumType.STRING)
    @Column(updatable = false)
    private ClientType client;

    @Column(nullable = false, length = 512)
    private String token;

    @Column(nullable = false)
    private LocalDateTime expiresAt;

    // 마지막 교체 직전의 토큰과 그 시각. 아직 교체된 적 없는 행에는 없다.
    @Column(length = 512)
    private String previousToken;

    @Column
    private LocalDateTime rotatedAt;

    public static LoginSession of(UUID id, UUID userId, ClientType client, String token, LocalDateTime expiresAt) {
        LoginSession session = new LoginSession();
        session.id = id;
        session.userId = userId;
        session.client = client;
        session.token = token;
        session.expiresAt = expiresAt;
        return session;
    }

    public void rotate(String newToken, LocalDateTime newExpiresAt, LocalDateTime now) {
        this.previousToken = this.token;
        this.rotatedAt = now;
        this.token = newToken;
        this.expiresAt = newExpiresAt;
    }
}
