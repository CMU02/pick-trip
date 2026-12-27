package travel_agency.pick_trip.domain.content.service;

import java.util.Optional;
import travel_agency.pick_trip.domain.content.adapter.ContentTypeCategory;
import travel_agency.pick_trip.domain.content.dto.response.ContentSummaryResponse;
import travel_agency.pick_trip.domain.content.entity.TravelContent;

/** DB 행을 목록 카드 응답으로 바꾼다. */
public final class ContentSummaries {

    private ContentSummaries() {
    }

    /** 응답 DTO가 원시 타입이라, 좌표·카테고리·유형 ID가 없거나 정수가 아니면 카드를 만들 수 없어 비워 둔다. */
    public static Optional<ContentSummaryResponse> fromEntity(TravelContent content) {
        if (content.getLatitude() == null || content.getLongitude() == null
                || content.getCategory() == null || content.getContentTypeId() == null) {
            return Optional.empty();
        }
        int contentTypeId;
        try {
            contentTypeId = Integer.parseInt(content.getContentTypeId());
        } catch (NumberFormatException e) {
            return Optional.empty();
        }
        return Optional.of(new ContentSummaryResponse(
                content.getSourceContentId(), content.getTitle(), contentTypeId,
                content.getAddress(), content.getRepresentativeImage(),
                content.getLatitude(), content.getLongitude(),
                content.getCategory(), content.getSummary(), content.getCategory().isIndoor(),
                content.getRegion().name(), null, ContentTypeCategory.stayMinutesFor(contentTypeId)));
    }
}
