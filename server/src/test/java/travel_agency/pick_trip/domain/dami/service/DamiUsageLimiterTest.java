package travel_agency.pick_trip.domain.dami.service;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import org.junit.jupiter.api.Test;
import travel_agency.pick_trip.gloal.error.ErrorCode;
import travel_agency.pick_trip.gloal.error.exception.DamiException;
import travel_agency.pick_trip.infra.ai.dami.DamiProperties;

class DamiUsageLimiterTest {

    private static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");

    /** 가변 시계: 테스트에서 날짜를 넘긴다. */
    private static class MutableClock extends Clock {
        Instant now = Instant.parse("2026-12-12T03:00:00Z");
        @Override public ZoneId getZone() { return SEOUL; }
        @Override public Clock withZone(ZoneId zone) { return this; }
        @Override public Instant instant() { return now; }
    }

    private static DamiProperties props(int guest, int user, int global) {
        return new DamiProperties(null, null, null, null, null, null, guest, user, global);
    }

    private static void callTimes(DamiUsageLimiter l, String key, int n) {
        for (int i = 0; i < n; i++) l.acquire(key);
    }

    @Test
    void guest21st_throws() {
        var l = new DamiUsageLimiter(props(20, 60, 2000), new MutableClock());
        callTimes(l, "d:x", 20);

        assertThatThrownBy(() -> l.acquire("d:x"))
                .isInstanceOfSatisfying(DamiException.class,
                        e -> org.assertj.core.api.Assertions.assertThat(e.getErrorCode()).isEqualTo(ErrorCode.DAMI_RATE_LIMITED));
    }

    @Test
    void user61st_throws() {
        var l = new DamiUsageLimiter(props(20, 60, 2000), new MutableClock());
        callTimes(l, "u:1", 60);

        assertThatThrownBy(() -> l.acquire("u:1")).isInstanceOf(DamiException.class);
        assertThatCode(() -> l.acquire("u:2")).doesNotThrowAnyException();
    }

    @Test
    void globalLimit_blocksEveryone() {
        var l = new DamiUsageLimiter(props(20, 60, 3), new MutableClock());
        l.acquire("d:a");
        l.acquire("d:b");
        l.acquire("u:1");

        assertThatThrownBy(() -> l.acquire("d:c")).isInstanceOf(DamiException.class);
    }

    @Test
    void nextDay_resets() {
        var clock = new MutableClock();
        var l = new DamiUsageLimiter(props(1, 60, 2000), clock);
        l.acquire("d:x");
        assertThatThrownBy(() -> l.acquire("d:x")).isInstanceOf(DamiException.class);

        clock.now = clock.now.plusSeconds(24 * 3600);

        assertThatCode(() -> l.acquire("d:x")).doesNotThrowAnyException();
    }

    @Test
    void rejectedCall_doesNotConsume() {
        var clock = new MutableClock();
        var l = new DamiUsageLimiter(props(2, 60, 2), clock);
        l.acquire("d:a");
        l.acquire("d:b");
        // 전체 한도에 막힌 호출이 d:x 카운터를 올렸다면 다음 날 1회만 쓸 수 있다.
        assertThatThrownBy(() -> l.acquire("d:x")).isInstanceOf(DamiException.class);
        clock.now = clock.now.plusSeconds(24 * 3600);

        assertThatCode(() -> { l.acquire("d:x"); l.acquire("d:x"); }).doesNotThrowAnyException();
    }
}
