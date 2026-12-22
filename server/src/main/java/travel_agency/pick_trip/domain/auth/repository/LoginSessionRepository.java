package travel_agency.pick_trip.domain.auth.repository;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import travel_agency.pick_trip.domain.auth.entity.LoginSession;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface LoginSessionRepository extends JpaRepository<LoginSession, UUID> {

    /** 같은 토큰으로 동시에 온 요청이 둘 다 교체하면 먼저 응답한 토큰이 무효가 되므로, 행을 잠가 차례로 처리한다. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select s from LoginSession s where s.id = :id")
    Optional<LoginSession> findByIdForUpdate(@Param("id") UUID id);

    List<LoginSession> findByUserIdOrderByExpiresAtAsc(UUID userId);

    /** 다른 요청이 먼저 지운 행이어도 실패하지 않도록 조회 없이 지운다. */
    @Modifying
    @Query("delete from LoginSession s where s.id = :id and s.userId = :userId")
    void deleteByIdAndUserId(@Param("id") UUID id, @Param("userId") UUID userId);

    @Modifying
    @Query("delete from LoginSession s where s.userId = :userId")
    void deleteAllByUserId(@Param("userId") UUID userId);
}
