package travel_agency.pick_trip.domain.dami.service;

import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;
import travel_agency.pick_trip.gloal.error.ErrorCode;
import travel_agency.pick_trip.gloal.error.exception.DamiException;
import travel_agency.pick_trip.infra.ai.dami.DamiProperties;

/** 사람별·비로그인 전체·전체 하루 호출 한도. key는 로그인이면 "u:"+userId, 아니면 "d:"+deviceId. */
@Component
public class DamiUsageLimiter {

    private static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");

    private final DamiProperties props;
    private final Clock clock;

    // shortcut: 서버 1대·메모리 카운터라 재시작하면 초기화된다, 서버를 늘리면 DB·Redis로 옮긴다
    private final Map<String, Integer> counts = new ConcurrentHashMap<>();
    private LocalDate day;
    private int total;
    private int guestTotal;

    @Autowired
    public DamiUsageLimiter(DamiProperties props) {
        this(props, Clock.system(SEOUL));
    }

    public DamiUsageLimiter(DamiProperties props, Clock clock) {
        this.props = props;
        this.clock = clock;
    }

    /** 전체 → 비로그인 전체 → 사람별 순서로 확인하고, 모두 통과할 때만 함께 올린다. */
    public synchronized void acquire(String key) {
        LocalDate today = LocalDate.now(clock.withZone(SEOUL));
        if (!today.equals(day)) {
            day = today;
            counts.clear();
            total = 0;
            guestTotal = 0;
        }
        boolean guest = !key.startsWith("u:");
        int personLimit = guest ? props.guestDailyLimit() : props.userDailyLimit();
        // 기기 id는 앱이 만들어 바꿔 보낼 수 있어, 비로그인 호출 합계에도 따로 상한을 둔다.
        if (total >= props.globalDailyLimit() || (guest && guestTotal >= props.guestGlobalDailyLimit())
                || counts.getOrDefault(key, 0) >= personLimit) {
            throw new DamiException(ErrorCode.DAMI_RATE_LIMITED);
        }
        total++;
        if (guest) {
            guestTotal++;
        }
        counts.merge(key, 1, Integer::sum);
    }
}
