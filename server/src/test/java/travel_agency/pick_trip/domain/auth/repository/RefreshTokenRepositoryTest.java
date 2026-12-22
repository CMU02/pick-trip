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
import travel_agency.pick_trip.domain.auth.entity.RefreshToken;

/**
 * 실제 MySQL 로 행 잠금과 재로그인 덮어쓰기를 검증한다.
 * 서로 다른 트랜잭션이 커밋된 값을 봐야 하므로 테스트를 감싸는 트랜잭션은 끈다.
 */
@DataJpaTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@Testcontainers
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class RefreshTokenRepositoryTest {

    private static final LocalDateTime NOW = LocalDateTime.of(2026, 12, 22, 12, 0);

    @Container
    @ServiceConnection
    static final MySQLContainer<?> MYSQL = new MySQLContainer<>("mysql:8.4");

    @Autowired
    private RefreshTokenRepository refreshTokenRepository;

    @Autowired
    private PlatformTransactionManager transactionManager;

    @Test
    @DisplayName("다른 요청이 교체하는 동안 기다렸다가 교체된 토큰을 읽는다.")
    void findByUserIdForUpdateWaitsForRotation() {
        // given
        UUID userId = UUID.randomUUID();
        refreshTokenRepository.save(RefreshToken.of(userId, "first", NOW.plusDays(14)));
        TransactionTemplate transaction = new TransactionTemplate(transactionManager);

        // when
        CompletableFuture<String> waiting = transaction.execute(status -> {
            refreshTokenRepository.findByUserIdForUpdate(userId).orElseThrow()
                    .rotate("second", NOW.plusDays(14), NOW);
            CompletableFuture<String> other = CompletableFuture.supplyAsync(() -> transaction.execute(
                    inner -> refreshTokenRepository.findByUserIdForUpdate(userId).orElseThrow().getToken()));
            assertThatThrownBy(() -> other.get(500, TimeUnit.MILLISECONDS)).isInstanceOf(TimeoutException.class);
            return other;
        });

        // then
        assertThat(waiting).succeedsWithin(10, TimeUnit.SECONDS).isEqualTo("second");
    }

    @Test
    @DisplayName("재로그인으로 새 토큰을 저장하면 직전 토큰과 교체 시각이 지워진다.")
    void saveOnReLoginClearsPreviousToken() {
        // given
        UUID userId = UUID.randomUUID();
        RefreshToken rotated = RefreshToken.of(userId, "first", NOW.plusDays(14));
        rotated.rotate("second", NOW.plusDays(14), NOW);
        refreshTokenRepository.save(rotated);

        // when
        refreshTokenRepository.save(RefreshToken.of(userId, "third", NOW.plusDays(14)));

        // then
        RefreshToken found = refreshTokenRepository.findById(userId).orElseThrow();
        assertThat(found.getToken()).isEqualTo("third");
        assertThat(found.getPreviousToken()).isNull();
        assertThat(found.getRotatedAt()).isNull();
    }
}
