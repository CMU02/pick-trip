package travel_agency.pick_trip.domain.content.repository.projection;

/** 콘텐츠의 대표 사진. 저장된 대표 사진도 상세 사진도 없으면 {@code imageUrl}은 null. */
public record RepresentativeImageProjection(String contentId, String imageUrl) {
}
