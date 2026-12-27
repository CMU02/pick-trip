package travel_agency.pick_trip.domain.itinerary.service;

import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import travel_agency.pick_trip.domain.itinerary.client.PublicHolidayClient;
import travel_agency.pick_trip.domain.itinerary.client.dto.PublicHolidayResponse;
import travel_agency.pick_trip.domain.itinerary.entity.PublicHoliday;
import travel_agency.pick_trip.domain.itinerary.repository.PublicHolidayRepository;
import travel_agency.pick_trip.gloal.error.ExternalApiFailure;

/** 공휴일 수집과 조회. 일정 생성은 저장된 공휴일만 읽으므로 외부 API 가 멈춰도 영향을 받지 않는다. */
@Slf4j
@Service
@RequiredArgsConstructor
public class PublicHolidayService {

    /** 한 해 공휴일은 20여 건이라 한 페이지로 모두 받는다. */
    private static final int MAX_ROWS = 100;

    private final PublicHolidayClient publicHolidayClient;
    private final PublicHolidayRepository publicHolidayRepository;

    /**
     * 한 해의 공휴일을 받아 저장된 것과 맞춘다. 조회에 실패하거나 결과가 비면 저장된 공휴일을 그대로 둔다.
     * 외부 호출 동안 트랜잭션을 잡지 않으며, 중간에 멈춰도 공휴일이 비지 않도록 저장한 뒤에 지운다.
     */
    public void collectYear(int year) {
        Map<LocalDate, PublicHoliday> fetched;
        try {
            PublicHolidayResponse response = publicHolidayClient.getHolidays(year, MAX_ROWS);
            // 일부만 온 응답으로 맞추면 나머지 공휴일이 지워진다.
            if (response == null || response.isError() || response.isPartial()) {
                log.warn("[공휴일] {}년 오류·부분 응답 code={} - 건너뜀", year, response == null ? null : response.resultCode());
                return;
            }
            fetched = response.items().stream()
                    .filter(item -> "Y".equals(item.isHoliday()))
                    .map(item -> new PublicHoliday(
                            LocalDate.parse(item.locdate(), DateTimeFormatter.BASIC_ISO_DATE), item.dateName()))
                    .collect(Collectors.toMap(PublicHoliday::getHolidayDate, holiday -> holiday, (first, same) -> first));
        } catch (RuntimeException e) {
            log.warn("[공휴일] {}년 조회 실패 - 건너뜀: {}", year, ExternalApiFailure.summarize(e));
            return;
        }
        if (fetched.isEmpty()) {
            log.info("[공휴일] {}년 자료 없음", year);
            return;
        }

        List<PublicHoliday> cancelled = publicHolidayRepository
                .findByHolidayDateBetween(LocalDate.of(year, 1, 1), LocalDate.of(year, 12, 31)).stream()
                .filter(stored -> !fetched.containsKey(stored.getHolidayDate()))
                .toList();
        publicHolidayRepository.saveAll(fetched.values());
        publicHolidayRepository.deleteAll(cancelled);
        log.info("[공휴일] {}년 {}일 저장, {}일 삭제", year, fetched.size(), cancelled.size());
    }

    /** 저장된 모든 공휴일 날짜. */
    @Transactional(readOnly = true)
    public Set<LocalDate> findDates() {
        return publicHolidayRepository.findAll().stream()
                .map(PublicHoliday::getHolidayDate)
                .collect(Collectors.toSet());
    }
}
