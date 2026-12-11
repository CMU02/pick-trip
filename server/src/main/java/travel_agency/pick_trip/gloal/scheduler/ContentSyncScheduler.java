package travel_agency.pick_trip.gloal.scheduler;

import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import travel_agency.pick_trip.domain.content.service.ContentCollectService;
import travel_agency.pick_trip.domain.content.service.ContentSyncService;
import travel_agency.pick_trip.domain.content.service.DetailCallBudget;
import travel_agency.pick_trip.domain.content.service.FestivalCollectService;
import travel_agency.pick_trip.domain.content.service.ImageEnrichService;
import travel_agency.pick_trip.domain.content.service.PhotoSyncService;
import travel_agency.pick_trip.domain.region.Region;

/**
 * TourAPI 콘텐츠 동기화·이미지 보강 스케줄러 (수집 7단계). 모든 지역에 대해
 * {@link ContentSyncService}로 변경분을 반영하고 {@link ImageEnrichService}로 이미지를 보강한다.
 * 매일에는 {@link ContentCollectService}·{@link FestivalCollectService}로 콘텐츠·축제를 증분 수집하며,
 * 모든 지역이 상세 호출 예산 하나를 공유한다.
 *
 * <p>{@code @Scheduled}는 {@code @EnableScheduling}이 활성화된 운영 프로파일에서만 동작한다
 * ({@link travel_agency.pick_trip.gloal.config.SchedulingConfig}). 갱신 실패 시 기존 데이터를 유지한다.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class ContentSyncScheduler {

    private final ContentSyncService contentSyncService;
    private final ImageEnrichService imageEnrichService;
    private final PhotoSyncService photoSyncService;
    private final ContentCollectService contentCollectService;
    private final FestivalCollectService festivalCollectService;

    /** 실행 1회당 상세 API 호출 상한(콘텐츠 1건 = 3콜). */
    @Value("${tour-api.collect.max-detail-calls:600}")
    private int maxDetailCalls;

    /** 기본 정보 동기화 + 이미지 보강 + 관광사진 증분 동기화. 기본값: 매주 월요일 새벽 4시. */
    @Scheduled(cron = "${tour-api.sync.cron:0 0 4 * * MON}")
    public void syncAllRegions() {
        log.info("[스케줄] TourAPI 동기화·이미지 보강 시작");
        for (Region region : Region.values()) {
            runStep(() -> contentSyncService.syncRegion(region), "콘텐츠 동기화", region);
            runStep(() -> imageEnrichService.enrichRegion(region), "이미지 보강", region);
        }
        runStep(photoSyncService::syncRecentPhotos, "관광사진 증분 동기화", null);
        log.info("[스케줄] TourAPI 동기화·이미지 보강 완료");
    }

    /** 콘텐츠·축제 증분 수집. 기본값: 매일 새벽 3시(서울). 호출 예산은 모든 지역이 공유한다. */
    @Scheduled(cron = "${tour-api.collect.cron:0 0 3 * * *}", zone = "Asia/Seoul")
    public void collectDaily() {
        log.info("[스케줄] 콘텐츠·축제 일일 수집 시작");
        DetailCallBudget budget = new DetailCallBudget(maxDetailCalls);
        for (Region region : Region.values()) {
            runStep(() -> contentCollectService.collectRegion(region, budget), "콘텐츠 수집", region);
        }
        String today = LocalDate.now(ZoneId.of("Asia/Seoul")).format(DateTimeFormatter.BASIC_ISO_DATE);
        for (Region region : Region.values()) {
            runStep(() -> festivalCollectService.collectFestivals(region, today), "축제 수집", region);
        }
        log.info("[스케줄] 콘텐츠·축제 일일 수집 완료 (남은 호출 예산 {})", budget.remaining());
    }

    /**
     * 한 단계의 예외를 격리한다. 특정 지역·단계 실패가 나머지 지역과 후속 단계(관광사진 동기화)를
     * 중단시키지 않도록 {@link RuntimeException}을 잡아 스택트레이스를 로그에 남기고 계속 진행한다.
     * (갱신 실패 시 기존 데이터를 유지한다는 동기화 전략과 일치)
     */
    private void runStep(Runnable step, String stepName, Region region) {
        try {
            step.run();
        } catch (RuntimeException e) {
            if (region != null) {
                log.error("[스케줄] {} {} 단계 실패 - 건너뜀: {}", region, stepName, e.getMessage(), e);
            } else {
                log.error("[스케줄] {} 단계 실패 - 건너뜀: {}", stepName, e.getMessage(), e);
            }
        }
    }
}
