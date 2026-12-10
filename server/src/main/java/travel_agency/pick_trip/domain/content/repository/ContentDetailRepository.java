package travel_agency.pick_trip.domain.content.repository;

import org.springframework.data.jpa.repository.JpaRepository;
import travel_agency.pick_trip.domain.content.entity.ContentDetail;

public interface ContentDetailRepository extends JpaRepository<ContentDetail, String> {
}
