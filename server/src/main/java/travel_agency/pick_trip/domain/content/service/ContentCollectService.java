package travel_agency.pick_trip.domain.content.service;

import feign.FeignException;
import feign.RetryableException;
import java.util.List;
import java.util.Optional;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import travel_agency.pick_trip.domain.content.client.TourApiClient;
import travel_agency.pick_trip.domain.content.client.dto.TourApiDetailCommonResponse;
import travel_agency.pick_trip.domain.content.client.dto.TourApiDetailImageResponse;
import travel_agency.pick_trip.domain.content.client.dto.TourApiDetailIntroResponse;
import travel_agency.pick_trip.domain.content.client.dto.TourApiListResponse;
import travel_agency.pick_trip.domain.content.client.dto.TourApiResponse;
import travel_agency.pick_trip.domain.content.entity.ContentCategory;
import travel_agency.pick_trip.domain.content.entity.ContentDetail;
import travel_agency.pick_trip.domain.content.entity.ContentImage;
import travel_agency.pick_trip.domain.content.entity.DataStatus;
import travel_agency.pick_trip.domain.content.entity.TravelContent;
import travel_agency.pick_trip.domain.content.repository.TravelContentRepository;
import travel_agency.pick_trip.domain.region.Region;
import travel_agency.pick_trip.gloal.error.ExternalApiFailure;

/**
 * TourAPI 콘텐츠 수집 (수집 4단계). {@code /areaBasedList2}로 후보를 모으고
 * {@code /detailCommon2}·{@code /detailIntro2}·{@code /detailImage2}로 보강해
 * {@link TravelContent}/{@link ContentDetail}/{@link ContentImage}에 upsert한다.
 *
 * <p>보조 캐시 적재이며 실시간 조회 흐름은 변경하지 않는다. 콘텐츠 단위로 {@link FeignException}을
 * 잡아 일부 실패가 전체 수집을 막지 않게 하고, 실패 항목은 건너뛰며 로그를 남긴다. 저장 실패
 * ({@link RuntimeException})도 콘텐츠 단위로 격리한다.
 *
 * <p>외부 상세 호출은 트랜잭션 밖에서 수행하고, 영속화(save)만 콘텐츠 1건 단위의 짧은 트랜잭션
 * ({@link TransactionTemplate})으로 감싼다. 외부 응답 대기 동안 DB 커넥션을 점유하지 않게 한다.
 *
 * <p>목록은 전체 페이지를 읽고, 목록의 {@code modifiedtime}이 저장값과 같으면 상세를 다시 받지 않는다.
 * 상세 호출은 {@link DetailCallBudget}으로 실행당 상한을 두고, 재시도 대상 실패({@link RetryableException})가
 * 나면 그 실행의 남은 상세 호출을 멈춘다. 상세를 받지 못한 기존 콘텐츠에도
 * 검수 값({@link ContentTraitService})은 매번 적용한다.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class ContentCollectService {

    /** MVP 콘텐츠 타입: 관광지·문화시설·축제·여행코스·레포츠·쇼핑·음식 */
    private static final List<String> MVP_CONTENT_TYPE_IDS =
            List.of("12", "14", "15", "25", "28", "38", "39");
    private static final int PAGE_SIZE = 100;
    /** 타입별 목록 페이지 안전 상한(페이지 계산 오류로 무한 호출되지 않게). */
    private static final int MAX_PAGES = 20;
    /** 콘텐츠 1건의 상세 호출 수: common·intro·image */
    private static final int DETAIL_CALLS_PER_CONTENT = 3;

    private final TourApiClient tourApiClient;
    private final TravelContentRepository travelContentRepository;
    private final ContentCollectMapper mapper;
    private final TransactionTemplate transactionTemplate;
    private final ContentTraitService contentTraitService;

    /**
     * 지역의 MVP 콘텐츠 타입을 모두 수집한다. 상세 호출은 {@code budget} 안에서만 한다.
     * 반환값은 상세를 받아 저장한 건수.
     */
    public int collectRegion(Region region, DetailCallBudget budget) {
        int collected = 0;
        for (String contentTypeId : MVP_CONTENT_TYPE_IDS) {
            collected += collectRegionByType(region, contentTypeId, budget);
        }
        log.info("[수집] {} 지역 콘텐츠 {}건 적재 (남은 상세 호출 {})", region, collected, budget.remaining());
        return collected;
    }

    private int collectRegionByType(Region region, String contentTypeId, DetailCallBudget budget) {
        int count = 0;
        for (int pageNo = 1; pageNo <= MAX_PAGES; pageNo++) {
            TourApiListResponse response;
            try {
                response = tourApiClient.getAreaBasedList(
                        region.getLDongRegnCd(), region.getLDongSignguCd(), contentTypeId, pageNo, PAGE_SIZE);
            } catch (FeignException e) {
                log.warn("[수집] 목록 조회 실패 region={} type={} page={} - 건너뜀: {}",
                        region, contentTypeId, pageNo, ExternalApiFailure.summarize(e));
                break;
            }
            if (response != null && response.isError()) {
                log.warn("[수집] 목록 TourAPI 오류 응답 region={} type={} page={} code={} - 건너뜀",
                        region, contentTypeId, pageNo, response.resultCode());
                break;
            }

            List<TourApiListResponse.Item> items = mapper.listItems(response);
            if (items.isEmpty()) {
                break;
            }
            for (TourApiListResponse.Item item : items) {
                if (upsertContent(region, item, budget)) {
                    count++;
                }
            }
            // 항목이 비어 있지 않으면 body 는 null 이 아니다.
            int totalCount = response.response().body().totalCount();
            if (pageNo * PAGE_SIZE >= totalCount) {
                break;
            }
            if (pageNo == MAX_PAGES) {
                log.warn("[수집] 목록 페이지 상한 {}에 도달 region={} type={} totalCount={} - 남은 항목 건너뜀",
                        MAX_PAGES, region, contentTypeId, totalCount);
            }
        }
        return count;
    }

    /** 반환값: 상세를 받아 저장했으면 true. */
    private boolean upsertContent(Region region, TourApiListResponse.Item listItem, DetailCallBudget budget) {
        String contentId = listItem.contentid();
        if (contentId == null || contentId.isBlank()) {
            return false;
        }
        Optional<TravelContent> existing;
        try {
            existing = travelContentRepository.findById(contentId);
        } catch (RuntimeException e) {
            log.error("[수집] 콘텐츠 {} 조회 실패 - 건너뜀", contentId, e);
            return false;
        }
        boolean unchanged = existing.isPresent()
                && listItem.modifiedtime() != null
                && listItem.modifiedtime().equals(existing.get().getModifiedTime());

        if (!unchanged && budget.tryConsume(DETAIL_CALLS_PER_CONTENT)) {
            try {
                if (fetchAndPersist(region, listItem, existing.isEmpty())) {
                    return true;
                }
            } catch (RetryableException e) {
                // 재시도로 논리 호출 1회가 HTTP 요청 여러 번이 될 수 있어, 상한을 지키려 남은 상세 호출을 멈춘다.
                budget.exhaust();
                log.warn("[수집] 콘텐츠 {} 상세 호출 재시도 실패 - 이번 실행의 남은 상세 호출 중단: {}",
                        contentId, ExternalApiFailure.summarize(e));
            } catch (FeignException e) {
                log.warn("[수집] 콘텐츠 {} 상세 보강 실패 - 건너뜀: {}", contentId, ExternalApiFailure.summarize(e));
            } catch (RuntimeException e) {
                // 저장 실패(제약 위반 등)가 지역의 남은 콘텐츠 수집을 막지 않게 한다.
                log.error("[수집] 콘텐츠 {} 저장 실패 - 건너뜀", contentId, e);
            }
        }

        // 상세를 받지 못한 기존 콘텐츠(변경 없음·상한 소진·실패)에도 검수 값은 적용한다.
        if (existing.isPresent()) {
            try {
                transactionTemplate.executeWithoutResult(status ->
                        travelContentRepository.findById(contentId).ifPresent(content -> {
                            contentTraitService.applyTraits(content, listItem.lclsSystm1(), listItem.lclsSystm2());
                            travelContentRepository.save(content);
                        }));
            } catch (RuntimeException e) {
                log.error("[수집] 콘텐츠 {} 검수 값 적용 실패 - 건너뜀", contentId, e);
            }
        }
        return false;
    }

    /**
     * 상세 3종을 받아 저장한다. 반환값: 저장했으면 true. 오류 응답(HTTP 200 + 비정상 결과코드)이면
     * 저장하지 않아 수정 시각이 찍히지 않고 다음 실행에 다시 받는다.
     */
    private boolean fetchAndPersist(Region region, TourApiListResponse.Item listItem, boolean isNew) {
        String contentId = listItem.contentid();
        // 외부 상세 호출은 트랜잭션 밖에서 수행해 DB 커넥션을 점유하지 않는다.
        TourApiDetailCommonResponse commonResponse = tourApiClient.getDetailCommon(contentId);
        if (isErrorResponse(commonResponse, contentId, "공통")) {
            return false;
        }
        TourApiDetailCommonResponse.Item common = mapper.firstCommon(commonResponse);
        // 공통 정보 없이 신규 행을 만들면 제목·좌표만 있는 반쪽 행이 된다. 남은 상세 호출도 하지 않는다.
        if (common == null && isNew) {
            log.warn("[수집] 콘텐츠 {} 공통 정보 없음 - 신규 저장 건너뜀", contentId);
            return false;
        }
        String contentTypeId = resolveContentTypeId(common, listItem);
        TourApiDetailIntroResponse.Item intro = null;
        if (contentTypeId != null && !contentTypeId.isBlank()) {
            TourApiDetailIntroResponse introResponse = tourApiClient.getDetailIntro(contentId, contentTypeId);
            if (isErrorResponse(introResponse, contentId, "소개")) {
                return false;
            }
            intro = mapper.firstIntro(introResponse);
        }
        TourApiDetailImageResponse imageResponse = tourApiClient.getDetailImage(contentId);
        if (isErrorResponse(imageResponse, contentId, "이미지")) {
            return false;
        }
        List<ContentImage> images = mapper.toContentImages(imageResponse);

        // 영속화만 짧은 트랜잭션으로 감싼다.
        TourApiDetailIntroResponse.Item introRef = intro;
        transactionTemplate.executeWithoutResult(status ->
                persistContent(region, listItem, common, introRef, images));
        return true;
    }

    private boolean isErrorResponse(TourApiResponse response, String contentId, String detailName) {
        if (response == null || !response.isError()) {
            return false;
        }
        log.warn("[수집] 콘텐츠 {} {} 정보 TourAPI 오류 응답 code={} - 건너뜀",
                contentId, detailName, response.resultCode());
        return true;
    }

    /** 외부 호출로 모은 상세 데이터를 트랜잭션 안에서 엔티티에 반영하고 저장한다. */
    private void persistContent(Region region, TourApiListResponse.Item listItem,
            TourApiDetailCommonResponse.Item common, TourApiDetailIntroResponse.Item intro,
            List<ContentImage> images) {
        TravelContent content = travelContentRepository.findById(listItem.contentid())
                .orElseGet(() -> newContent(region, listItem));

        if (common != null) {
            content.updateSourceData(
                    common.contenttypeid(),
                    common.title(),
                    resolveCategory(common, listItem),
                    common.overview(),
                    mapper.buildAddress(common.addr1(), common.addr2()),
                    mapper.parseLatitude(common.mapy()),
                    mapper.parseLongitude(common.mapx()),
                    common.tel(),
                    common.homepage(),
                    common.firstimage(),
                    listItem.modifiedtime()
            );
        }
        if (intro != null) {
            ContentDetail detail = content.getDetail();
            if (detail == null) {
                detail = ContentDetail.builder().build();
                content.assignDetail(detail);
            }
            detail.updateIntro(
                    intro.resolvedUseTime(),
                    intro.resolvedRestDate(),
                    intro.resolvedParking(),
                    intro.resolvedBabyCarriage(),
                    intro.chkpet(),
                    intro.usefee()
            );
        }
        if (!images.isEmpty()) {
            content.replaceImages(images);
        }
        contentTraitService.applyTraits(content, listItem.lclsSystm1(), listItem.lclsSystm2());
        travelContentRepository.save(content);
    }

    /**
     * TourAPI 신분류체계 원본 코드({@code lclsSystm1/2})를 내부 6종 카테고리로 변환한다.
     * 코드가 없으면 콘텐츠 타입으로 대체한다(축제 15가 ATTRACTION으로 덮이지 않게).
     */
    private ContentCategory resolveCategory(TourApiDetailCommonResponse.Item common,
            TourApiListResponse.Item listItem) {
        if (common == null) {
            return null;
        }
        return ContentCategory.resolve(common.lclsSystm1(), common.lclsSystm2(),
                resolveContentTypeId(common, listItem));
    }

    /** 상세(common) 타입을 우선 사용하고, 없으면 목록 항목의 타입을 쓴다. */
    private String resolveContentTypeId(TourApiDetailCommonResponse.Item common,
            TourApiListResponse.Item listItem) {
        if (common != null && common.contenttypeid() != null && !common.contenttypeid().isBlank()) {
            return common.contenttypeid();
        }
        return listItem.contenttypeid();
    }

    private TravelContent newContent(Region region, TourApiListResponse.Item listItem) {
        return TravelContent.builder()
                .sourceContentId(listItem.contentid())
                .contentTypeId(listItem.contenttypeid())
                .title(listItem.title())
                .region(region)
                .latitude(mapper.parseLatitude(listItem.mapy()))
                .longitude(mapper.parseLongitude(listItem.mapx()))
                .firstImage(listItem.firstimage())
                .dataStatus(DataStatus.ACTIVE)
                .build();
    }
}
