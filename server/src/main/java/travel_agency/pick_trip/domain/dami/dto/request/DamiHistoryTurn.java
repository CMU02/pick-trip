package travel_agency.pick_trip.domain.dami.dto.request;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;

public record DamiHistoryTurn(
        @NotBlank @Size(max = 1000) String user,
        @Size(max = 1000) String dami,
        @Size(max = 12) List<@NotNull @Valid DamiHistoryPlace> places) {}
