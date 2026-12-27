package travel_agency.pick_trip.domain.content.service;

import feign.FeignException;
import java.util.List;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import travel_agency.pick_trip.domain.content.client.TourApiClient;
import travel_agency.pick_trip.domain.content.client.dto.TourApiFestivalResponse;
import travel_agency.pick_trip.domain.content.entity.ContentCategory;
import travel_agency.pick_trip.domain.content.entity.ContentDetail;
import travel_agency.pick_trip.domain.content.entity.DataStatus;
import travel_agency.pick_trip.domain.content.entity.TravelContent;
import travel_agency.pick_trip.domain.content.repository.TravelContentRepository;
import travel_agency.pick_trip.domain.region.Region;
import travel_agency.pick_trip.gloal.error.ExternalApiFailure;

/**
 * TourAPI 축제 수집 (수집 5단계). {@code /searchFestival2}로 여행 날짜 기준 축제를 모아
 * {@link TravelContent}(타입 15)와 {@link ContentDetail}의 행사 기간에 upsert한다.
 *
 * <p>저장한 {@code eventStartDate}/{@code eventEndDate}는 AI 일정 생성의 제약 조건으로 사용된다.
 * 호출 실패 시 예외를 전파하지 않고 기존 데이터를 유지하며 로그를 남긴다.
 *
 * <p>외부 조회는 트랜잭션 밖에서 수행하고, upsert(save)만 축제 1건 단위의 짧은 트랜잭션으로 감싼다.
 * 한 건의 저장 실패는 로그를 남기고 건너뛴다.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class FestivalCollectService {

    private static final String FESTIVAL_CONTENT_TYPE_ID = "15";
    private static final int PAGE_SIZE = 100;
    private static final int MAX_PAGES = 20;

    private final TourApiClient tourApiClient;
    private final TravelContentRepository travelContentRepository;
    private final ContentCollectMapper mapper;
    private final TransactionTemplate transactionTemplate;
    private final ContentTraitService contentTraitService;

    /**
     * 지역의 축제를 수집한다. {@code eventStartDate}(yyyyMMdd) 이후 진행 중·예정 축제가 대상.
     * 반환값은 적재 건수.
     */
    public int collectFestivals(Region region, String eventStartDate) {
        int total = 0;
        for (int pageNo = 1; pageNo <= MAX_PAGES; pageNo++) {
            TourApiFestivalResponse response;
            try {
                response = tourApiClient.searchFestival(
                        eventStartDate, region.getLDongRegnCd(), region.getLDongSignguCd(), pageNo, PAGE_SIZE);
            } catch (FeignException e) {
                log.warn("[수집] 축제 조회 실패 region={} from={} page={} - 건너뜀: {}",
                        region, eventStartDate, pageNo, ExternalApiFailure.summarize(e));
                break;
            }
            if (response == null) {
                break;
            }
            if (response.isError()) {
                log.warn("[수집] 축제 TourAPI 오류 응답 region={} page={} code={} - 건너뜀",
                        region, pageNo, response.resultCode());
                break;
            }

            List<TourApiFestivalResponse.Item> festivals = response.festivals();
            if (festivals.isEmpty()) {
                break;
            }
            // 축제 1건 단위 트랜잭션: 한 건의 저장 실패가 페이지 전체를 롤백하지 않게 한다.
            for (TourApiFestivalResponse.Item item : festivals) {
                if (item.contentid() == null || item.contentid().isBlank()) {
                    continue;
                }
                try {
                    if (Boolean.TRUE.equals(transactionTemplate.execute(status -> upsertFestival(region, item)))) {
                        total++;
                    }
                } catch (RuntimeException e) {
                    log.error("[수집] 축제 {} 저장 실패 - 건너뜀", item.contentid(), e);
                }
            }
            // 항목이 비어 있지 않으면 body 는 null 이 아니다.
            int totalCount = response.response().body().totalCount();
            if (pageNo * PAGE_SIZE >= totalCount) {
                break;
            }
            if (pageNo == MAX_PAGES) {
                log.warn("[수집] 축제 페이지 상한 {}에 도달 region={} totalCount={} - 남은 항목 건너뜀",
                        MAX_PAGES, region, totalCount);
            }
        }
        log.info("[수집] {} 지역 축제 {}건 적재", region, total);
        return total;
    }

    private boolean upsertFestival(Region region, TourApiFestivalResponse.Item item) {
        TravelContent content = travelContentRepository.findById(item.contentid())
                .orElseGet(() -> newFestival(region, item));
        // 신분류 코드가 없으면 콘텐츠 수집이 신분류로 정한 카테고리·검수 값을 덮지 않는다.
        boolean hasLcls = isPresent(item.lclsSystm1()) || isPresent(item.lclsSystm2());
        ContentCategory category = hasLcls
                ? ContentCategory.resolve(item.lclsSystm1(), item.lclsSystm2(), FESTIVAL_CONTENT_TYPE_ID)
                : (content.getCategory() == null ? ContentCategory.FESTIVAL : null);

        content.updateSourceData(
                FESTIVAL_CONTENT_TYPE_ID,
                item.title(),
                category,
                null,
                mapper.buildAddress(item.addr1(), item.addr2()),
                mapper.parseLatitude(item.mapy()),
                mapper.parseLongitude(item.mapx()),
                item.tel(),
                null,
                item.firstimage(),
                null
        );

        ContentDetail detail = content.getDetail();
        if (detail == null) {
            detail = ContentDetail.builder().build();
            content.assignDetail(detail);
        }
        detail.updateEventPeriod(item.eventstartdate(), item.eventenddate());

        if (hasLcls || (detail.getWalkingLevel() == null && detail.getIndoorOutdoor() == null)) {
            contentTraitService.applyTraits(content, item.lclsSystm1(), item.lclsSystm2());
        }
        travelContentRepository.save(content);
        return true;
    }

    private static boolean isPresent(String value) {
        return value != null && !value.isBlank();
    }

    private TravelContent newFestival(Region region, TourApiFestivalResponse.Item item) {
        return TravelContent.builder()
                .sourceContentId(item.contentid())
                .contentTypeId(FESTIVAL_CONTENT_TYPE_ID)
                .title(item.title())
                .region(region)
                .latitude(mapper.parseLatitude(item.mapy()))
                .longitude(mapper.parseLongitude(item.mapx()))
                .firstImage(item.firstimage())
                .dataStatus(DataStatus.ACTIVE)
                .build();
    }
}
