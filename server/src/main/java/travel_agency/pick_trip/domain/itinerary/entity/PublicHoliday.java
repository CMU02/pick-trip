package travel_agency.pick_trip.domain.itinerary.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.LocalDate;
import lombok.AccessLevel;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;

/** 공휴일. 대체공휴일·임시공휴일·선거일을 포함한다. 같은 날에 둘이 겹치면(개천절·추석) 이름은 하나만 남긴다. */
@Getter
@Entity
@Table(name = "public_holidays")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
@AllArgsConstructor
public class PublicHoliday {

    @Id
    @Column(name = "holiday_date")
    private LocalDate holidayDate;

    @Column(nullable = false, length = 100)
    private String name;
}
