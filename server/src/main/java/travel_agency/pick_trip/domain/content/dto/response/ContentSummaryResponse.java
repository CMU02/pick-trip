package travel_agency.pick_trip.domain.content.dto.response;

import travel_agency.pick_trip.domain.content.PhotoUrls;
import travel_agency.pick_trip.domain.content.entity.ContentCategory;

public record ContentSummaryResponse(
        String contentId,
        String title,
        int contentTypeId,
        String address,
        String firstImage,
        double latitude,
        double longitude,
        ContentCategory category,
        String summary,
        boolean indoor,
        String region,
        VisitorStatsResponse visitorStats,
        /** 일정 생성이 이 장소에 쓰는 기본 체류 시간(분). 알 수 없으면 null. 나중에 붙인 필드라 끝에 둔다. */
        Integer defaultStayMinutes
) {

    public ContentSummaryResponse {
        firstImage = PhotoUrls.secure(firstImage);
    }

    /** 기본 체류 시간을 모르는 응답(이전 필드만 채우는 호출부)용. */
    public ContentSummaryResponse(String contentId, String title, int contentTypeId, String address,
                                  String firstImage, double latitude, double longitude, ContentCategory category,
                                  String summary, boolean indoor, String region, VisitorStatsResponse visitorStats) {
        this(contentId, title, contentTypeId, address, firstImage, latitude, longitude, category, summary, indoor,
                region, visitorStats, null);
    }

    public ContentSummaryResponse withFirstImage(String firstImage) {
        return new ContentSummaryResponse(
                contentId, title, contentTypeId, address, firstImage, latitude, longitude,
                category, summary, indoor, region, visitorStats, defaultStayMinutes);
    }

    /** 관광객수 지표를 덧붙인 사본. 지표를 만들 수 없으면 {@code null} 을 그대로 담는다. */
    public ContentSummaryResponse withVisitorStats(VisitorStatsResponse visitorStats) {
        return new ContentSummaryResponse(
                contentId, title, contentTypeId, address, firstImage, latitude, longitude,
                category, summary, indoor, region, visitorStats, defaultStayMinutes);
    }
}
