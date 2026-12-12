package travel_agency.pick_trip.domain.dami.dto.request;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import java.time.LocalDate;

public record DamiTripDate(
        @NotNull LocalDate startDate,
        @NotNull @Min(0) @Max(30) Integer nights) {}
