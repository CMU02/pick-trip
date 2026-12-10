package travel_agency.pick_trip.gloal.scheduler;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.BDDMockito.given;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;

import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;
import travel_agency.pick_trip.domain.content.service.ContentCollectService;
import travel_agency.pick_trip.domain.content.service.ContentSyncService;
import travel_agency.pick_trip.domain.content.service.DetailCallBudget;
import travel_agency.pick_trip.domain.content.service.FestivalCollectService;
import travel_agency.pick_trip.domain.content.service.ImageEnrichService;
import travel_agency.pick_trip.domain.content.service.PhotoSyncService;
import travel_agency.pick_trip.domain.region.Region;

@ExtendWith(MockitoExtension.class)
@DisplayName("ContentSyncScheduler")
class ContentSyncSchedulerTest {

    @Mock private ContentSyncService contentSyncService;
    @Mock private ImageEnrichService imageEnrichService;
    @Mock private PhotoSyncService photoSyncService;

    @Mock private ContentCollectService contentCollectService;
    @Mock private FestivalCollectService festivalCollectService;

    @InjectMocks private ContentSyncScheduler contentSyncScheduler;

    @BeforeEach
    void setUp() {
        ReflectionTestUtils.setField(contentSyncScheduler, "maxDetailCalls", 600);
    }

    @Test
    @DisplayName("모든 지역 동기화·이미지 보강과 관광사진 증분 동기화를 위임한다")
    void syncAllRegions_모든지역_위임() {
        contentSyncScheduler.syncAllRegions();

        for (Region region : Region.values()) {
            verify(contentSyncService).syncRegion(region);
            verify(imageEnrichService).enrichRegion(region);
        }
        verify(contentSyncService, times(Region.values().length)).syncRegion(org.mockito.ArgumentMatchers.any());
        verify(imageEnrichService, times(Region.values().length)).enrichRegion(org.mockito.ArgumentMatchers.any());
        verify(photoSyncService).syncRecentPhotos();
    }

    @Test
    @DisplayName("한 지역 단계가 실패해도 나머지 지역과 관광사진 동기화를 계속한다")
    void syncAllRegions_단계실패_격리() {
        Region first = Region.values()[0];
        given(contentSyncService.syncRegion(first)).willThrow(new RuntimeException("동기화 실패"));

        contentSyncScheduler.syncAllRegions();

        // 첫 지역의 동기화가 예외로 끝나도 같은 지역 이미지 보강, 다른 지역, 관광사진 동기화가 모두 호출된다.
        for (Region region : Region.values()) {
            verify(contentSyncService).syncRegion(region);
            verify(imageEnrichService).enrichRegion(region);
        }
        verify(photoSyncService).syncRecentPhotos();
    }

    @Test
    @DisplayName("매일 수집은 모든 지역의 콘텐츠와 축제를 한 번씩 수집한다")
    void collectDailyRunsAllRegions() {
        contentSyncScheduler.collectDaily();

        for (Region region : Region.values()) {
            verify(contentCollectService).collectRegion(eq(region), any());
            verify(festivalCollectService).collectFestivals(eq(region), anyString());
        }
    }

    @Test
    @DisplayName("모든 지역이 하나의 호출 예산을 공유한다")
    void collectDailySharesOneBudget() {
        ArgumentCaptor<DetailCallBudget> captor = ArgumentCaptor.forClass(DetailCallBudget.class);

        contentSyncScheduler.collectDaily();

        verify(contentCollectService, times(Region.values().length)).collectRegion(any(), captor.capture());
        assertThat(captor.getAllValues()).containsOnly(captor.getAllValues().get(0));
        assertThat(captor.getValue().remaining()).isEqualTo(600);
    }

    @Test
    @DisplayName("한 지역 수집이 실패해도 나머지 지역과 축제 수집을 계속한다")
    void collectDailyIsolatesFailures() {
        Region first = Region.values()[0];
        given(contentCollectService.collectRegion(eq(first), any())).willThrow(new RuntimeException("수집 실패"));

        contentSyncScheduler.collectDaily();

        for (Region region : Region.values()) {
            verify(contentCollectService).collectRegion(eq(region), any());
            verify(festivalCollectService).collectFestivals(eq(region), anyString());
        }
    }

    @Test
    @DisplayName("축제 시작일 기준은 서울 시간대의 오늘이다")
    void festivalDateIsTodayInSeoul() {
        String today = LocalDate.now(ZoneId.of("Asia/Seoul")).format(DateTimeFormatter.BASIC_ISO_DATE);

        contentSyncScheduler.collectDaily();

        for (Region region : Region.values()) {
            verify(festivalCollectService).collectFestivals(region, today);
        }
    }
}
