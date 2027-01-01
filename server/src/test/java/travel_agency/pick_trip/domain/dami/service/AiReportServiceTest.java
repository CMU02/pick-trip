package travel_agency.pick_trip.domain.dami.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.BDDMockito.given;
import static org.mockito.BDDMockito.willThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.reset;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.dao.DataAccessResourceFailureException;
import travel_agency.pick_trip.domain.dami.dto.request.AiReportRequest;
import travel_agency.pick_trip.domain.dami.entity.AiReport;
import travel_agency.pick_trip.domain.dami.entity.AiReportReason;
import travel_agency.pick_trip.domain.dami.entity.AiReportTarget;
import travel_agency.pick_trip.domain.dami.repository.AiReportRepository;
import travel_agency.pick_trip.gloal.error.exception.DamiException;

@DisplayName("AiReportService")
class AiReportServiceTest {

    private static final AiReportRequest REQUEST = new AiReportRequest(
            AiReportTarget.DAMI_REPLY, AiReportReason.OTHER, "답", null, null);

    private final Clock clock = Clock.fixed(Instant.parse("2027-01-01T20:00:00Z"), ZoneOffset.UTC);
    private final AiReportRepository repository = mock(AiReportRepository.class);
    private final AiReportService service =
            new AiReportService(repository, new AiReportUsageLimiter(clock), clock);

    @Test
    @DisplayName("저장에 실패한 신고는 하루 한도에 세지 않는다.")
    void failedSaveDoesNotConsumeLimit() {
        // given
        willThrow(new DataAccessResourceFailureException("down")).given(repository).save(any());
        for (int i = 0; i < 20; i++) {
            assertThatThrownBy(() -> service.report(REQUEST, "a"))
                    .isInstanceOf(DataAccessResourceFailureException.class);
        }

        // when
        reset(repository);

        // then
        for (int i = 0; i < 20; i++) {
            assertThatCode(() -> service.report(REQUEST, "a")).doesNotThrowAnyException();
        }
        assertThatThrownBy(() -> service.report(REQUEST, "a")).isInstanceOf(DamiException.class);
        verify(repository, times(20)).save(any());
    }

    @Test
    @DisplayName("접수 시각과 삭제 기준은 모두 한국 시각이고, 기준은 정확히 1년 전이다.")
    void usesSeoulTimeForCreationAndPurge() {
        // given
        given(repository.deleteCreatedAtOrBefore(any())).willReturn(3);

        // when
        service.report(REQUEST, "a");
        int deleted = service.purgeExpired();

        // then
        ArgumentCaptor<AiReport> saved = ArgumentCaptor.forClass(AiReport.class);
        verify(repository).save(saved.capture());
        assertThat(saved.getValue().getCreatedAt()).isEqualTo(LocalDateTime.of(2027, 1, 2, 5, 0));
        verify(repository).deleteCreatedAtOrBefore(LocalDateTime.of(2026, 1, 2, 5, 0));
        assertThat(deleted).isEqualTo(3);
    }
}
