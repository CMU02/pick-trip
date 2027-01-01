package travel_agency.pick_trip.gloal.scheduler;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import travel_agency.pick_trip.domain.dami.service.AiReportService;

/**
 * 접수한 지 1년이 지난 AI 답변 신고를 지우는 스케줄러 (#498). 운영 프로파일에서만 동작한다
 * ({@link travel_agency.pick_trip.gloal.config.SchedulingConfig}).
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class AiReportPurgeScheduler {

    private final AiReportService aiReportService;

    /** 기본값: 매일 새벽 4시 15분. 실패하면 다음 날 밀린 것까지 함께 지운다. */
    @Scheduled(cron = "${ai-report.purge.cron:0 15 4 * * *}", zone = "Asia/Seoul")
    public void purgeExpiredReports() {
        try {
            log.info("[스케줄] AI 답변 신고 삭제 완료 - {}건", aiReportService.purgeExpired());
        } catch (RuntimeException e) {
            log.error("[스케줄] AI 답변 신고 삭제 실패: {}", e.getMessage(), e);
        }
    }
}
