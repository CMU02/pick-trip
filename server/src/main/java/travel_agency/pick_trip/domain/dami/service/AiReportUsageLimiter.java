package travel_agency.pick_trip.domain.dami.service;

import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.HashMap;
import java.util.Map;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;
import travel_agency.pick_trip.gloal.error.ErrorCode;
import travel_agency.pick_trip.gloal.error.exception.DamiException;

/**
 * AI 답변 신고의 하루 한도(한국 시각 자정 기준). 기기 번호는 여기 메모리에만 두고 저장하지 않는다.
 * 담이 대화 한도({@link DamiUsageLimiter})와 따로 세어, 대화를 다 쓴 사람도 신고할 수 있다.
 */
@Component
public class AiReportUsageLimiter {

    private static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");
    private static final int PERSON_DAILY_LIMIT = 20;
    private static final int TOTAL_DAILY_LIMIT = 2000;
    private static final int MAX_DEVICE_ID_LENGTH = 64;
    /** 기기 번호가 없는 신고를 묶는 키. 빈 기기 번호는 쓰지 않으므로 실제 번호와 겹치지 않는다. */
    private static final String UNKNOWN_DEVICE = "";

    private final Clock clock;

    // shortcut: 서버 1대·메모리 카운터라 재시작하면 초기화된다, 서버를 늘리면 DB·Redis로 옮긴다
    private final Map<String, Integer> counts = new HashMap<>();
    private LocalDate day;
    private int total;

    @Autowired
    public AiReportUsageLimiter() {
        this(Clock.system(SEOUL));
    }

    AiReportUsageLimiter(Clock clock) {
        this.clock = clock;
    }

    /** 전체와 기기별 한도를 모두 통과할 때만 함께 올린다. 센 날을 돌려주며, 되돌릴 때 {@link #release} 에 넘긴다. */
    public synchronized LocalDate acquire(String deviceId) {
        LocalDate today = LocalDate.now(clock.withZone(SEOUL));
        if (!today.equals(day)) {
            day = today;
            counts.clear();
            total = 0;
        }
        String key = key(deviceId);
        if (total >= TOTAL_DAILY_LIMIT || counts.getOrDefault(key, 0) >= PERSON_DAILY_LIMIT) {
            throw new DamiException(ErrorCode.AI_REPORT_RATE_LIMITED);
        }
        total++;
        counts.merge(key, 1, Integer::sum);
        return today;
    }

    /**
     * 저장하지 못한 신고를 되돌린다. 그사이 자정이 지났으면 새 날의 집계를 깎지 않는다.
     * 0이 된 기기는 지워, 저장이 계속 실패하는 동안 기기 번호가 쌓이지 않게 한다.
     */
    public synchronized void release(String deviceId, LocalDate acquiredOn) {
        if (!acquiredOn.equals(day)) {
            return;
        }
        counts.computeIfPresent(key(deviceId), (key, count) -> count == 1 ? null : count - 1);
        total--;
    }

    /** 오늘 집계에 남아 있는 기기 수. */
    synchronized int trackedDevices() {
        return counts.size();
    }

    private static String key(String deviceId) {
        return StringUtils.hasText(deviceId) && deviceId.length() <= MAX_DEVICE_ID_LENGTH ? deviceId : UNKNOWN_DEVICE;
    }
}
