package travel_agency.pick_trip.domain.dami.dto.request;

import jakarta.validation.constraints.NotBlank;

public record DamiBasketItem(@NotBlank String contentId, String title, String priority, Integer stayMinutes) {}
