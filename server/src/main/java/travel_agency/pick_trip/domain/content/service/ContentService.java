package travel_agency.pick_trip.domain.content.service;

import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.function.Supplier;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import travel_agency.pick_trip.domain.content.adapter.PartialContentDetailException;
import travel_agency.pick_trip.domain.content.adapter.TourApiContentAdapter;
import travel_agency.pick_trip.domain.content.dto.request.ContentListRequest;
import travel_agency.pick_trip.domain.content.dto.response.ContentDetailResponse;
import travel_agency.pick_trip.domain.content.dto.response.ContentListResponse;
import travel_agency.pick_trip.domain.content.dto.response.ContentSummaryResponse;
import travel_agency.pick_trip.domain.content.dto.response.NearbyContentResponse;
import travel_agency.pick_trip.domain.content.dto.response.NearbyContentResponse.NearbyContentItem;
import travel_agency.pick_trip.domain.content.dto.response.NearbyContentResponse.NearbySource;
import travel_agency.pick_trip.domain.content.dto.response.VisitorStatsResponse;
import travel_agency.pick_trip.domain.content.entity.ContentCategory;
import travel_agency.pick_trip.domain.content.entity.ContentDetail;
import travel_agency.pick_trip.domain.content.entity.TravelContent;
import travel_agency.pick_trip.domain.content.repository.ContentDetailRepository;
import travel_agency.pick_trip.domain.content.repository.TravelContentRepository;
import travel_agency.pick_trip.domain.content.repository.projection.NearbyContentProjection;
import travel_agency.pick_trip.domain.region.Region;
import travel_agency.pick_trip.gloal.error.ErrorCode;
import travel_agency.pick_trip.gloal.error.exception.ContentException;

@Slf4j
@Service
@RequiredArgsConstructor
public class ContentService {

    static final double DEFAULT_RADIUS_KM = 5.0;
    static final double MAX_RADIUS_KM = 20.0;
    static final int DEFAULT_NEARBY_SIZE = 10;
    static final int MAX_NEARBY_SIZE = 30;

    private final TourApiContentAdapter adapter;
    private final TravelContentRepository travelContentRepository;
    private final ContentDetailRepository contentDetailRepository;
    private final RoadDistanceResolver roadDistanceResolver;
    private final VisitorStatsService visitorStatsService;
    private final RepresentativeImages representativeImages;
    private final StoredContents storedContents;

    /** 목록의 모든 항목은 같은 지역이므로 관광객수 지표를 한 번만 조회해 붙인다. */
    public ContentListResponse getContents(ContentListRequest request) {
        Region region = Region.fromCode(request.region());
        ContentListResponse response = withRepresentativeImages(liveOrStored(
                "목록 region=" + region + " page=" + request.page(),
                () -> adapter.fetchList(request, region),
                () -> storedContents.findList(request, region)));

        Map<String, VisitorStatsResponse> statsByContentId = findVisitorStats(
                region, response.items().stream().map(ContentSummaryResponse::contentId).toList());
        if (statsByContentId.isEmpty()) {
            return response;
        }
        return new ContentListResponse(
                response.totalCount(),
                response.page(),
                response.size(),
                response.items().stream()
                        .map(item -> item.withVisitorStats(statsByContentId.get(item.contentId())))
                        .toList());
    }

    public ContentDetailResponse getContentDetail(String contentId) {
        ContentDetailResponse detail = findDetail(contentId);
        Region region = detail.region() == null ? null : Region.fromCode(detail.region());
        return withEventPeriod(withRepresentativeImage(detail)
                .withVisitorStats(findVisitorStats(region, List.of(contentId)).get(contentId)));
    }

    /** 저장되지 않은 장소라도 공통 정보를 받았으면 받은 만큼 보여 준다. */
    private ContentDetailResponse findDetail(String contentId) {
        try {
            return liveOrStored(
                    "상세 contentId=" + contentId,
                    () -> adapter.fetchDetail(contentId),
                    () -> storedContents.findDetail(contentId));
        } catch (PartialContentDetailException e) {
            return e.getPartial();
        }
    }

    /**
     * 관광공사 API가 막히면 수집해 둔 장소로 대신한다. 대신할 장소가 없으면 원래 오류를 그대로 낸다.
     * 어댑터의 캐시 밖에서 대신하므로 결과가 캐시에 남지 않는다.
     */
    private static <T> T liveOrStored(String target, Supplier<T> live, Supplier<Optional<T>> stored) {
        try {
            return live.get();
        } catch (ContentException e) {
            if (e.getErrorCode() != ErrorCode.CONTENT_PROVIDER_FAILED) {
                throw e;
            }
            T found = findStored(stored).orElseThrow(() -> e);
            log.warn("[콘텐츠] 관광공사 API 실패 - 저장된 장소로 대신합니다: {}", target);
            return found;
        }
    }

    private static <T> Optional<T> findStored(Supplier<Optional<T>> stored) {
        try {
            return stored.get();
        } catch (RuntimeException e) {
            // DB 예외 메시지에는 SQL 원문이 들어 있어 종류만 남긴다.
            log.warn("[콘텐츠] 저장된 장소 조회 실패: {}", e.getClass().getName());
            return Optional.empty();
        }
    }

    /** 목록에는 나온 사진이 상세에서 사라지지 않게, 실시간 상세에 사진이 없으면 저장된 대표 사진을 쓴다. */
    private ContentDetailResponse withRepresentativeImage(ContentDetailResponse detail) {
        if (!detail.images().isEmpty()) {
            return detail;
        }
        String image = findRepresentativeImages(List.of(detail.contentId())).get(detail.contentId());
        return image == null ? detail : detail.withImages(List.of(new ContentDetailResponse.ImageItem(image, null)));
    }

    private ContentListResponse withRepresentativeImages(ContentListResponse response) {
        Map<String, String> images = findRepresentativeImages(response.items().stream()
                .filter(item -> RepresentativeImages.isBlank(item.firstImage()))
                .map(ContentSummaryResponse::contentId)
                .toList());
        if (images.isEmpty()) {
            return response;
        }
        return new ContentListResponse(
                response.totalCount(),
                response.page(),
                response.size(),
                response.items().stream()
                        .map(item -> images.containsKey(item.contentId())
                                ? item.withFirstImage(images.get(item.contentId()))
                                : item)
                        .toList());
    }

    /** 사진은 보조 정보라 조회가 실패해도 TourAPI 응답을 그대로 내려보낸다. */
    private Map<String, String> findRepresentativeImages(List<String> contentIds) {
        try {
            return representativeImages.findByContentIds(contentIds);
        } catch (RuntimeException e) {
            // DB 예외 메시지에는 SQL 원문이 들어 있어 종류만 남긴다.
            log.warn("[대표 사진] 조회 실패 - 원본 응답을 씁니다: {}", e.getClass().getName());
            return Map.of();
        }
    }

    /**
     * 축제 기간은 TourAPI 상세가 아니라 수집한 DB 행에 있다. 관광객수처럼 보조 정보라 조회가 실패해도
     * 상세 응답을 막지 않는다.
     */
    private ContentDetailResponse withEventPeriod(ContentDetailResponse response) {
        try {
            return contentDetailRepository.findById(response.contentId())
                    .map(row -> withEventPeriod(response, row))
                    .orElse(response);
        } catch (RuntimeException e) {
            // DB 예외 메시지에는 SQL 원문이 들어 있어 종류만 남긴다.
            log.warn("[축제 기간] 조회 실패 - 필드를 비웁니다: {}", e.getClass().getName());
            return response;
        }
    }

    private static ContentDetailResponse withEventPeriod(ContentDetailResponse response, ContentDetail row) {
        return response.withEventPeriod(parseEventDate(row.getEventStartDate()), parseEventDate(row.getEventEndDate()));
    }

    /** 저장된 yyyyMMdd 를 날짜로 바꾼다. 비었거나 해석할 수 없으면 null. */
    private static LocalDate parseEventDate(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        try {
            return LocalDate.parse(value.strip(), DateTimeFormatter.BASIC_ISO_DATE);
        } catch (DateTimeParseException e) {
            return null;
        }
    }

    /**
     * 관광객수 지표 조회. 지표는 보조 정보라 조회가 실패해도 콘텐츠 응답 자체를 막지 않고
     * 빈 결과(필드 {@code null})로 내려보낸다.
     */
    private Map<String, VisitorStatsResponse> findVisitorStats(Region region, List<String> contentIds) {
        try {
            return visitorStatsService.findByContentIds(region, contentIds);
        } catch (RuntimeException e) {
            // DB 예외 메시지에는 SQL 원문이 들어 있어 종류만 남긴다.
            log.warn("[관광객수] 지표 조회 실패 - 필드를 비웁니다: {}", e.getClass().getName());
            return Map.of();
        }
    }

    /**
     * 기준 콘텐츠의 좌표를 중심으로 반경 내 주변 콘텐츠를 거리순으로 조회한다.
     * {@code radiusKm} 는 (0, {@value #MAX_RADIUS_KM}] 로, {@code size} 는 [1, {@value #MAX_NEARBY_SIZE}] 로 클램프한다.
     *
     * <p>우선 로컬 적재분({@code travel_contents})에서 조회하고, 로컬로 답할 수 없으면
     * ({@code 기준 콘텐츠 미적재 · 좌표 없음/(0,0) · 주변 로컬 행 0건}) TourAPI {@code locationBasedList2}로 폴백한다.
     * 소스는 섞지 않으며 응답의 {@link NearbySource}로 구분한다. 좌표를 로컬·TourAPI 어디에서도 얻지 못하면
     * {@code CONTENT_LOCATION_UNKNOWN}, TourAPI 가 기준 콘텐츠를 모르면 {@code CONTENT_NOT_FOUND}.
     *
     * <p>직선 거리 후보를 {@link RoadDistanceResolver}로 실제 도로 거리로 다시 매겨 정렬한다.
     * 길찾기 실패 시 직선 거리 순서를 유지한다(항목별 {@code distanceBasis}로 구분).
     */
    public NearbyContentResponse getNearbyContents(String contentId, double radiusKm, int size) {
        double effectiveRadiusKm = clampRadiusKm(radiusKm);
        int effectiveSize = clampSize(size);

        Optional<TravelContent> localOrigin = travelContentRepository.findById(contentId);
        Double localLat = localOrigin.map(TravelContent::getLatitude).orElse(null);
        Double localLng = localOrigin.map(TravelContent::getLongitude).orElse(null);

        if (hasUsableCoordinates(localLat, localLng)) {
            List<NearbyContentItem> localCandidates = travelContentRepository
                    .findNearby(contentId, localLat, localLng, effectiveRadiusKm, effectiveSize)
                    .stream()
                    .map(ContentService::toItem)
                    .toList();
            if (!localCandidates.isEmpty()) {
                List<NearbyContentItem> ranked = roadDistanceResolver
                        .resolve(localLat, localLng, localCandidates, effectiveSize);
                return new NearbyContentResponse(
                        contentId, effectiveRadiusKm, NearbySource.LOCAL, ranked);
            }
            return fallbackToProvider(contentId, localLat, localLng, effectiveRadiusKm, effectiveSize);
        }

        // 로컬에 없거나 좌표가 불완전 → TourAPI 상세로 좌표를 확보한다.
        // fetchDetail 이 CONTENT_NOT_FOUND / CONTENT_PROVIDER_FAILED 를 그대로 위임한다.
        ContentDetailResponse detail = adapter.fetchDetail(contentId);
        if (!hasUsableCoordinates(detail.latitude(), detail.longitude())) {
            throw new ContentException(ErrorCode.CONTENT_LOCATION_UNKNOWN);
        }
        return fallbackToProvider(
                contentId, detail.latitude(), detail.longitude(), effectiveRadiusKm, effectiveSize);
    }

    private NearbyContentResponse fallbackToProvider(
            String originContentId, double lat, double lng, double radiusKm, int size) {
        List<NearbyContentItem> fetched = adapter.fetchNearby(originContentId, lat, lng, radiusKm, size);
        Map<String, String> images = findRepresentativeImages(fetched.stream()
                .filter(item -> RepresentativeImages.isBlank(item.firstImage()))
                .map(NearbyContentItem::contentId)
                .toList());
        List<NearbyContentItem> candidates = fetched.stream()
                .map(item -> images.containsKey(item.contentId())
                        ? item.withFirstImage(images.get(item.contentId()))
                        : item)
                .toList();
        List<NearbyContentItem> ranked = roadDistanceResolver.resolve(lat, lng, candidates, size);
        return new NearbyContentResponse(originContentId, radiusKm, NearbySource.TOURAPI, ranked);
    }

    private static boolean hasUsableCoordinates(Double lat, Double lng) {
        return lat != null && lng != null && !(lat == 0.0 && lng == 0.0);
    }

    private static double clampRadiusKm(double radiusKm) {
        if (Double.isNaN(radiusKm) || radiusKm <= 0) {
            return DEFAULT_RADIUS_KM;
        }
        return Math.min(radiusKm, MAX_RADIUS_KM);
    }

    private static int clampSize(int size) {
        if (size <= 0) {
            return DEFAULT_NEARBY_SIZE;
        }
        return Math.min(size, MAX_NEARBY_SIZE);
    }

    private static NearbyContentItem toItem(NearbyContentProjection row) {
        return new NearbyContentItem(
                row.getSourceContentId(),
                row.getTitle(),
                row.getContentTypeId(),
                row.getAddress(),
                row.getFirstImage(),
                row.getLatitude() != null ? row.getLatitude() : 0.0,
                row.getLongitude() != null ? row.getLongitude() : 0.0,
                row.getCategory() != null ? ContentCategory.valueOf(row.getCategory()) : null,
                row.getSummary(),
                row.getRegion(),
                roundToTwo(row.getDistanceKm())
        );
    }

    private static double roundToTwo(Double distanceKm) {
        if (distanceKm == null) {
            return 0.0;
        }
        return Math.round(distanceKm * 100.0) / 100.0;
    }
}
