package travel_agency.pick_trip.domain.dami.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record DamiHistoryPlace(
        @NotBlank @Size(max = 40) String contentId,
        @Size(max = 100) String title,
        @Size(max = 20) String region) {}
