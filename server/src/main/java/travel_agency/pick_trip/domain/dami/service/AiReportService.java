package travel_agency.pick_trip.domain.dami.service;

import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;
import travel_agency.pick_trip.domain.dami.dto.request.AiReportRequest;
import travel_agency.pick_trip.domain.dami.entity.AiReport;
import travel_agency.pick_trip.domain.dami.repository.AiReportRepository;

/** AI 답변 신고 접수와 보관 기간이 지난 신고의 삭제 (ADR 0042). */
@Slf4j
@Service
public class AiReportService {

    private static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");
    private static final int RETENTION_YEARS = 1;

    private final AiReportRepository repository;
    private final AiReportUsageLimiter limiter;
    private final Clock clock;

    @Autowired
    public AiReportService(AiReportRepository repository, AiReportUsageLimiter limiter) {
        this(repository, limiter, Clock.system(SEOUL));
    }

    AiReportService(AiReportRepository repository, AiReportUsageLimiter limiter, Clock clock) {
        this.repository = repository;
        this.limiter = limiter;
        this.clock = clock;
    }

    /**
     * 신고를 저장한다. 신고한 사람을 알 수 있는 값은 저장하지 않고, 본문은 로그에 남기지 않는다.
     *
     * <p>커밋 실패까지 잡아 한도를 되돌려야 하므로 {@code @Transactional} 을 붙이지 않는다.
     * 쓰기가 한 번이라 {@code save} 자체의 트랜잭션으로 충분하다.
     */
    public void report(AiReportRequest request, String deviceId) {
        LocalDate acquiredOn = limiter.acquire(deviceId);
        try {
            repository.save(AiReport.of(request.target(), request.reason(), request.content(),
                    textOrNull(request.question()), textOrNull(request.detail()), now()));
        } catch (RuntimeException e) {
            limiter.release(deviceId, acquiredOn);
            throw e;
        }
        log.info("AI 답변 신고 접수 - target: {}, reason: {}", request.target(), request.reason());
    }

    /** 접수한 지 1년이 지난 신고를 지우고 지운 수를 돌려준다. */
    @Transactional
    public int purgeExpired() {
        return repository.deleteCreatedAtOrBefore(now().minusYears(RETENTION_YEARS));
    }

    private LocalDateTime now() {
        return LocalDateTime.now(clock.withZone(SEOUL));
    }

    private static String textOrNull(String value) {
        return StringUtils.hasText(value) ? value : null;
    }
}
