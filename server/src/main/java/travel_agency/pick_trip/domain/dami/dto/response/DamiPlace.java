package travel_agency.pick_trip.domain.dami.dto.response;

import travel_agency.pick_trip.domain.content.dto.response.ContentSummaryResponse;

public record DamiPlace(ContentSummaryResponse content, String reason) {}
