package travel_agency.pick_trip.gloal.scheduler;

import java.time.Year;
import java.time.ZoneId;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import travel_agency.pick_trip.domain.itinerary.service.PublicHolidayService;

/**
 * 공휴일 수집 스케줄러 (#307). 운영 프로파일에서만 동작한다
 * ({@link travel_agency.pick_trip.gloal.config.SchedulingConfig}).
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class PublicHolidayScheduler {

    /** 원천은 2년 뒤까지 준다(2026-12 확인: 2028년까지). */
    private static final int YEARS_AHEAD = 2;

    private final PublicHolidayService publicHolidayService;

    /** 임시·대체공휴일은 공포된 뒤에야 나오므로 날마다 다시 받는다. 기본값: 매일 새벽 4시 30분. */
    @Scheduled(cron = "${public-holiday.collect.cron:0 30 4 * * *}", zone = "Asia/Seoul")
    public void collectPublicHolidays() {
        int thisYear = Year.now(ZoneId.of("Asia/Seoul")).getValue();
        for (int year = thisYear; year <= thisYear + YEARS_AHEAD; year++) {
            try {
                publicHolidayService.collectYear(year);
            } catch (RuntimeException e) {
                log.error("[스케줄] 공휴일 수집({}) 실패 - 건너뜀: {}", year, e.getMessage(), e);
            }
        }
    }
}
