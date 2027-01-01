package travel_agency.pick_trip.domain.dami.repository;

import java.time.LocalDateTime;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import travel_agency.pick_trip.domain.dami.entity.AiReport;

public interface AiReportRepository extends JpaRepository<AiReport, Long> {

    /** {@code cutoff} 까지 접수한 신고를 조회 없이 한 번에 지우고 지운 수를 돌려준다. created_at 색인을 탄다. */
    @Modifying
    @Query("delete from AiReport r where r.createdAt <= :cutoff")
    int deleteCreatedAtOrBefore(@Param("cutoff") LocalDateTime cutoff);
}
