package travel_agency.pick_trip.domain.dami.dto.request;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import java.util.List;

public record DamiMessageRequest(
        @NotBlank @Size(max = 500) String message,
        @NotNull @Size(max = 20) List<@NotNull @Valid DamiHistoryTurn> history,
        @NotNull @Valid DamiTrip trip,
        @NotNull LocalDate today) {}
