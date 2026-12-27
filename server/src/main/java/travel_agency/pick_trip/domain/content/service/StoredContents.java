package travel_agency.pick_trip.domain.content.service;

import java.util.Comparator;
import java.util.List;
import java.util.Optional;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import travel_agency.pick_trip.domain.content.adapter.ContentTypeCategory;
import travel_agency.pick_trip.domain.content.dto.request.ContentListRequest;
import travel_agency.pick_trip.domain.content.dto.response.ContentDetailResponse;
import travel_agency.pick_trip.domain.content.dto.response.ContentListResponse;
import travel_agency.pick_trip.domain.content.dto.response.ContentSummaryResponse;
import travel_agency.pick_trip.domain.content.entity.ContentCategory;
import travel_agency.pick_trip.domain.content.entity.ContentDetail;
import travel_agency.pick_trip.domain.content.entity.ContentImage;
import travel_agency.pick_trip.domain.content.entity.DataStatus;
import travel_agency.pick_trip.domain.content.entity.ImageSource;
import travel_agency.pick_trip.domain.content.entity.TravelContent;
import travel_agency.pick_trip.domain.content.repository.TravelContentRepository;
import travel_agency.pick_trip.domain.region.Region;

/**
 * 관광공사 API가 막혔을 때 수집해 둔 DB 행으로 목록과 상세를 만든다.
 * 화면이 평소와 같은 값을 받도록, 없는 값은 실시간 응답({@code TourApiContentMapper})과 같은 빈 값으로 둔다.
 */
@Component
@RequiredArgsConstructor
public class StoredContents {

    /** 정렬을 정하지 않은 TourAPI 목록은 제목순으로 온다. 제목이 같아도 쪽 사이에서 겹치지 않게 id를 덧붙인다. */
    private static final Sort TOUR_API_ORDER = Sort.by("title", "sourceContentId");

    private final TravelContentRepository travelContentRepository;

    /** 그 지역의 장소가 하나도 없을 때만 비어 있다. 조건에 맞는 장소만 없으면 평소처럼 빈 목록을 준다. */
    @Transactional(readOnly = true)
    public Optional<ContentListResponse> findList(ContentListRequest request, Region region) {
        String typeId = ContentTypeCategory.resolveContentTypeId(
                request.contentTypeId(), request.indoorOnly(), request.companion());
        String keyword = request.keyword() == null ? "" : request.keyword().strip();
        Pageable pageable = PageRequest.of(request.page(), request.size(), TOUR_API_ORDER);

        Page<TravelContent> found = typeId == null || typeId.isBlank()
                ? travelContentRepository.findByRegionAndDataStatusAndTitleContaining(
                        region, DataStatus.ACTIVE, keyword, pageable)
                : travelContentRepository.findByRegionAndDataStatusAndContentTypeIdAndTitleContaining(
                        region, DataStatus.ACTIVE, typeId, keyword, pageable);
        if (found.getTotalElements() == 0
                && !travelContentRepository.existsByRegionAndDataStatus(region, DataStatus.ACTIVE)) {
            return Optional.empty();
        }
        return Optional.of(new ContentListResponse((int) found.getTotalElements(), request.page(), request.size(),
                found.stream().map(StoredContents::toSummary).toList()));
    }

    @Transactional(readOnly = true)
    public Optional<ContentDetailResponse> findDetail(String contentId) {
        return travelContentRepository.findById(contentId)
                .filter(content -> content.getDataStatus() == DataStatus.ACTIVE)
                .map(StoredContents::toDetail);
    }

    private static ContentSummaryResponse toSummary(TravelContent content) {
        int contentTypeId = contentTypeId(content);
        ContentCategory category = category(content);
        return new ContentSummaryResponse(
                content.getSourceContentId(),
                content.getTitle(),
                contentTypeId,
                orEmpty(content.getAddress()),
                orEmpty(content.getRepresentativeImage()),
                orZero(content.getLatitude()),
                orZero(content.getLongitude()),
                category,
                null,
                category.isIndoor(),
                content.getRegion().name(),
                null,
                ContentTypeCategory.stayMinutesFor(contentTypeId));
    }

    private static ContentDetailResponse toDetail(TravelContent content) {
        int contentTypeId = contentTypeId(content);
        ContentCategory category = category(content);
        Optional<ContentDetail> detail = Optional.ofNullable(content.getDetail());
        return new ContentDetailResponse(
                content.getSourceContentId(),
                content.getTitle(),
                contentTypeId,
                orEmpty(content.getAddress()),
                orEmpty(content.getTel()),
                orEmpty(content.getHomepage()),
                orZero(content.getLatitude()),
                orZero(content.getLongitude()),
                orEmpty(content.getSummary()),
                detail.map(ContentDetail::getUseTime).orElse(null),
                detail.map(ContentDetail::getRestDate).orElse(null),
                detail.map(ContentDetail::getParking).orElse(null),
                detail.map(ContentDetail::getUseFee).orElse(null),
                detail.map(ContentDetail::getChkBabyCarriage).orElse(null),
                detail.map(ContentDetail::getChkPet).orElse(null),
                ContentTypeCategory.stayDurationFor(contentTypeId),
                null,
                "TourAPI",
                images(content),
                category,
                category.isIndoor(),
                content.getRegion().name(),
                null);
    }

    /** 실시간 상세처럼 TourAPI 사진만 싣는다. 비면 {@link ContentService}가 대표 사진으로 채운다. */
    private static List<ContentDetailResponse.ImageItem> images(TravelContent content) {
        return content.getImages().stream()
                .filter(image -> image.getSource() == ImageSource.TOUR_API)
                .filter(image -> !RepresentativeImages.isBlank(image.getImageUrl()))
                .sorted(Comparator.comparing(ContentImage::getImageId))
                .map(image -> new ContentDetailResponse.ImageItem(image.getImageUrl(), image.getTitle()))
                .toList();
    }

    private static ContentCategory category(TravelContent content) {
        return content.getCategory() != null
                ? content.getCategory()
                : ContentCategory.fromContentTypeId(content.getContentTypeId());
    }

    private static int contentTypeId(TravelContent content) {
        try {
            return Integer.parseInt(content.getContentTypeId());
        } catch (NumberFormatException e) {
            return 0;
        }
    }

    private static String orEmpty(String value) {
        return value == null ? "" : value;
    }

    private static double orZero(Double value) {
        return value == null ? 0.0 : value;
    }
}
