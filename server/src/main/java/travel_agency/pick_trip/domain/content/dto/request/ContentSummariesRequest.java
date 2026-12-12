package travel_agency.pick_trip.domain.content.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;

public record ContentSummariesRequest(
        @NotEmpty @Size(max = 30) List<@NotNull @NotBlank String> contentIds
) {
}
