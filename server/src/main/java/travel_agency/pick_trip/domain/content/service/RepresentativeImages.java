package travel_agency.pick_trip.domain.content.service;

import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import travel_agency.pick_trip.domain.content.repository.TravelContentRepository;
import travel_agency.pick_trip.domain.content.repository.projection.RepresentativeImageProjection;

/** TourAPI 실시간 응답·스냅샷처럼 콘텐츠 행을 읽지 않는 곳에서 빈 대표 사진을 채울 때 쓴다. */
@Component
@RequiredArgsConstructor
public class RepresentativeImages {

    private final TravelContentRepository travelContentRepository;

    /** 사진이 빈 항목의 id만 넘긴다. 한 번의 조회로 읽고, 사진이 없는 id는 결과에서 빠진다. */
    public Map<String, String> findByContentIds(List<String> contentIds) {
        if (contentIds.isEmpty()) {
            return Map.of();
        }
        return travelContentRepository.findRepresentativeImages(contentIds).stream()
                .filter(row -> !isBlank(row.imageUrl()))
                .collect(Collectors.toMap(RepresentativeImageProjection::contentId,
                        RepresentativeImageProjection::imageUrl));
    }

    public static boolean isBlank(String url) {
        return url == null || url.isBlank();
    }
}
