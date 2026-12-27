package travel_agency.pick_trip.domain.basket.dto.response;

import travel_agency.pick_trip.domain.content.PhotoUrls;
import java.util.UUID;
import travel_agency.pick_trip.domain.basket.entity.BasketItem;
import travel_agency.pick_trip.domain.basket.entity.Priority;

/**
 * 바구니 항목 응답.
 */
public record BasketItemResponse(
        UUID itemId,
        String contentId,
        String title,
        String thumbnailUrl,
        String contentTypeId,
        Priority priority,
        Integer desiredStayMinutes
) {

    public BasketItemResponse {
        thumbnailUrl = PhotoUrls.secure(thumbnailUrl);
    }

    public static BasketItemResponse from(BasketItem item) {
        return from(item, item.getThumbnailUrl());
    }

    public static BasketItemResponse from(BasketItem item, String thumbnailUrl) {
        return new BasketItemResponse(
                item.getItemId(),
                item.getContentId(),
                item.getTitle(),
                thumbnailUrl,
                item.getContentTypeId(),
                item.getPriority(),
                item.getDesiredStayMinutes()
        );
    }
}
