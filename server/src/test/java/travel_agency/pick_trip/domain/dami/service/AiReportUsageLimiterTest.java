package travel_agency.pick_trip.domain.dami.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullSource;
import org.junit.jupiter.params.provider.ValueSource;
import travel_agency.pick_trip.gloal.error.ErrorCode;
import travel_agency.pick_trip.gloal.error.exception.DamiException;

@DisplayName("AI 답변 신고 하루 한도")
class AiReportUsageLimiterTest {

    /** 서버 시간대가 UTC 여도 한국 시각으로 날짜를 넘기는지 보려고 UTC 시계를 쓴다. */
    private static class MutableClock extends Clock {
        private Instant now = Instant.parse("2027-01-01T03:00:00Z");

        @Override public ZoneId getZone() { return ZoneOffset.UTC; }
        @Override public Clock withZone(ZoneId zone) { return Clock.fixed(now, zone); }
        @Override public Instant instant() { return now; }
    }

    private final MutableClock clock = new MutableClock();
    private final AiReportUsageLimiter limiter = new AiReportUsageLimiter(clock);

    private void acquire(String deviceId, int times) {
        for (int i = 0; i < times; i++) {
            limiter.acquire(deviceId);
        }
    }

    private void assertLimited(String deviceId) {
        assertThatThrownBy(() -> limiter.acquire(deviceId))
                .isInstanceOf(DamiException.class)
                .extracting("errorCode").isEqualTo(ErrorCode.AI_REPORT_RATE_LIMITED);
    }

    @Test
    @DisplayName("한 기기는 하루 20건까지 받고, 다른 기기는 따로 센다.")
    void limitsEachDeviceTo20() {
        // when
        acquire("a", 20);

        // then
        assertLimited("a");
        assertThatCode(() -> limiter.acquire("b")).doesNotThrowAnyException();
    }

    @ParameterizedTest
    @NullSource
    @ValueSource(strings = {"", "  ", "12345678901234567890123456789012345678901234567890123456789012345"})
    @DisplayName("기기 번호가 없거나 쓸 수 없으면(65자) 한 사람으로 묶어 센다.")
    void countsMissingDeviceAsOnePerson(String deviceId) {
        // given
        acquire(null, 19);

        // when
        limiter.acquire(deviceId);

        // then
        assertLimited(null);
    }

    @Test
    @DisplayName("전체는 하루 2000건까지 받는다.")
    void limitsTotalTo2000() {
        // given
        for (int i = 0; i < 100; i++) {
            acquire("device-" + i, 20);
        }

        // when / then
        assertLimited("new-device");
    }

    @Test
    @DisplayName("막힌 신고는 전체 합계를 올리지 않는다.")
    void rejectedReportDoesNotConsumeTotal() {
        // given
        acquire("a", 20);
        for (int i = 0; i < 2000; i++) {
            assertLimited("a");
        }

        // when / then
        assertThatCode(() -> limiter.acquire("b")).doesNotThrowAnyException();
    }

    @Test
    @DisplayName("한국 시각 자정에 초기화한다.")
    void resetsAtSeoulMidnight() {
        // given
        clock.now = Instant.parse("2027-01-01T14:59:59Z"); // 한국 23:59:59
        acquire("a", 20);
        assertLimited("a");

        // when
        clock.now = Instant.parse("2027-01-01T15:00:00Z"); // 한국 다음 날 00:00

        // then
        acquire("a", 20);
        assertLimited("a");
    }

    @Test
    @DisplayName("저장하지 못한 신고는 기기와 전체에서 모두 되돌린다.")
    void releaseGivesBackCount() {
        // given
        LocalDate day = limiter.acquire("device-0");
        acquire("device-0", 19);
        for (int i = 1; i < 100; i++) {
            acquire("device-" + i, 20);
        }

        // when
        limiter.release("device-0", day);

        // then
        assertThatCode(() -> limiter.acquire("device-0")).doesNotThrowAnyException();
        assertLimited("device-0");
    }

    @Test
    @DisplayName("저장이 계속 실패해도 되돌린 기기 번호를 메모리에 남기지 않는다.")
    void releaseForgetsDeviceWithNoReports() {
        // when
        for (int i = 0; i < 50; i++) {
            limiter.release("device-" + i, limiter.acquire("device-" + i));
        }

        // then
        assertThat(limiter.trackedDevices()).isZero();
    }

    @Test
    @DisplayName("자정이 지난 뒤 되돌려도 같은 기기가 새 날에 센 집계를 깎지 않는다.")
    void releaseAfterMidnightKeepsNewDay() {
        // given
        LocalDate yesterday = limiter.acquire("a");
        clock.now = clock.now.plusSeconds(24 * 3600);
        acquire("a", 20);

        // when
        limiter.release("a", yesterday);

        // then
        assertLimited("a");
    }
}
