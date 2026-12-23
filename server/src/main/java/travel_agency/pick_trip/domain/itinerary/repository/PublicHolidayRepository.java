package travel_agency.pick_trip.domain.itinerary.repository;

import java.time.LocalDate;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import travel_agency.pick_trip.domain.itinerary.entity.PublicHoliday;

public interface PublicHolidayRepository extends JpaRepository<PublicHoliday, LocalDate> {

    List<PublicHoliday> findByHolidayDateBetween(LocalDate from, LocalDate to);
}
