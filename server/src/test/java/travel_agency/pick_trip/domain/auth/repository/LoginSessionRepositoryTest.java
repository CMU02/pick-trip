package travel_agency.pick_trip.domain.auth.repository;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.LocalDateTime;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.boot.jdbc.test.autoconfigure.AutoConfigureTestDatabase;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.containers.MySQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import travel_agency.pick_trip.domain.auth.entity.ClientType;
import travel_agency.pick_trip.domain.auth.entity.LoginSession;

/**
 * 실제 MySQL 로 행 잠금과 회원 단위 조회·삭제를 검증한다.
 * 서로 다른 트랜잭션이 커밋된 값을 봐야 하므로 테스트를 감싸는 트랜잭션은 끈다.
 */
@DataJpaTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@Testcontainers
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class LoginSessionRepositoryTest {

    private static final LocalDateTime NOW = LocalDateTime.of(2026, 12, 22, 12, 0);

    @Container
    @ServiceConnection
    static final MySQLContainer<?> MYSQL = new MySQLContainer<>("mysql:8.4");

    @Autowired
    private LoginSessionRepository loginSessionRepository;

    @Autowired
    private PlatformTransactionManager transactionManager;

    @Test
    @DisplayName("다른 요청이 교체하는 동안 기다렸다가 교체된 토큰을 읽는다.")
    void findByIdForUpdateWaitsForRotation() {
        // given
        UUID id = save(UUID.randomUUID(), "first", NOW.plusDays(14));
        TransactionTemplate transaction = new TransactionTemplate(transactionManager);

        // when
        CompletableFuture<String> waiting = transaction.execute(status -> {
            loginSessionRepository.findByIdForUpdate(id).orElseThrow()
                    .rotate("second", NOW.plusDays(14), NOW);
            CompletableFuture<String> other = CompletableFuture.supplyAsync(() -> transaction.execute(
                    inner -> loginSessionRepository.findByIdForUpdate(id).orElseThrow().getToken()));
            assertThatThrownBy(() -> other.get(500, TimeUnit.MILLISECONDS)).isInstanceOf(TimeoutException.class);
            return other;
        });

        // then
        assertThat(waiting).succeedsWithin(10, TimeUnit.SECONDS).isEqualTo("second");
    }

    @Test
    @DisplayName("회원의 세션만 만료 시각이 이른 순서로 읽는다.")
    void findByUserIdReturnsOwnSessionsInExpiryOrder() {
        // given
        UUID userId = UUID.randomUUID();
        save(userId, "later", NOW.plusDays(2));
        save(userId, "sooner", NOW.plusDays(1));
        save(UUID.randomUUID(), "other", NOW);

        // when / then
        assertThat(loginSessionRepository.findByUserIdOrderByExpiresAtAsc(userId))
                .extracting(LoginSession::getToken)
                .containsExactly("sooner", "later");
    }

    @Test
    @DisplayName("세션 하나를 지울 때 회원이 다르면 지우지 않는다.")
    void deleteByIdAndUserIdRequiresOwner() {
        // given
        UUID userId = UUID.randomUUID();
        UUID target = save(userId, "target", NOW);
        UUID remaining = save(userId, "remaining", NOW);
        TransactionTemplate transaction = new TransactionTemplate(transactionManager);

        // when
        transaction.executeWithoutResult(status -> {
            loginSessionRepository.deleteByIdAndUserId(target, userId);
            loginSessionRepository.deleteByIdAndUserId(remaining, UUID.randomUUID());
        });

        // then
        assertThat(loginSessionRepository.findByUserIdOrderByExpiresAtAsc(userId))
                .extracting(LoginSession::getId)
                .containsExactly(remaining);
    }

    private UUID save(UUID userId, String token, LocalDateTime expiresAt) {
        return loginSessionRepository.save(
                LoginSession.of(UUID.randomUUID(), userId, ClientType.WEB, token, expiresAt)).getId();
    }
}
