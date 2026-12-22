package travel_agency.pick_trip.domain.auth.repository;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import travel_agency.pick_trip.domain.auth.entity.RefreshToken;

import java.util.Optional;
import java.util.UUID;

public interface RefreshTokenRepository extends JpaRepository<RefreshToken, UUID> {

    /** 같은 토큰으로 동시에 온 요청이 둘 다 교체하면 먼저 응답한 토큰이 무효가 되므로, 행을 잠가 차례로 처리한다. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select r from RefreshToken r where r.userId = :userId")
    Optional<RefreshToken> findByUserIdForUpdate(@Param("userId") UUID userId);
}
