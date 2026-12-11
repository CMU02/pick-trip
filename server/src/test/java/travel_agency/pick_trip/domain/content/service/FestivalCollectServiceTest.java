package travel_agency.pick_trip.domain.content.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.BDDMockito.given;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;

import feign.FeignException;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.transaction.support.TransactionCallback;
import org.springframework.transaction.support.TransactionTemplate;
import travel_agency.pick_trip.domain.content.client.TourApiClient;
import travel_agency.pick_trip.domain.content.client.dto.TourApiFestivalResponse;
import java.util.Set;
import travel_agency.pick_trip.domain.content.entity.ContentCategory;
import travel_agency.pick_trip.domain.content.entity.ContentDetail;
import travel_agency.pick_trip.domain.content.entity.IndoorOutdoor;
import travel_agency.pick_trip.domain.content.entity.WalkingLevel;
import travel_agency.pick_trip.domain.content.entity.TravelContent;
import travel_agency.pick_trip.domain.content.repository.TravelContentRepository;
import travel_agency.pick_trip.domain.region.Region;

@ExtendWith(MockitoExtension.class)
@DisplayName("FestivalCollectService")
class FestivalCollectServiceTest {

    @Mock private TourApiClient tourApiClient;
    @Mock private TravelContentRepository travelContentRepository;
    @Mock private TransactionTemplate transactionTemplate;
    @Mock private ContentTraitService contentTraitService;

    private FestivalCollectService festivalCollectService;

    private static final Region REGION = Region.HADONG; // areaCode=36, sigunguCode=18
    private static final String EVENT_FROM = "20260701";
    private static final String FESTIVAL_ID = "2733967";

    @BeforeEach
    void setUp() {
        festivalCollectService = new FestivalCollectService(
                tourApiClient, travelContentRepository, new ContentCollectMapper(), transactionTemplate,
                contentTraitService);
        // execute 는 콜백(축제 upsert)을 즉시 실행하도록 스텁한다.
        lenient().when(transactionTemplate.execute(any())).thenAnswer(inv ->
                inv.getArgument(0, TransactionCallback.class).doInTransaction(null));
    }

    private TourApiFestivalResponse festivalResponse(TourApiFestivalResponse.Item... items) {
        return new TourApiFestivalResponse(new TourApiFestivalResponse.Response(
                new TourApiFestivalResponse.Body(new TourApiFestivalResponse.Items(List.of(items)), 100, 1, items.length)));
    }

    private TourApiFestivalResponse.Item festivalItem() {
        return festivalItem(FESTIVAL_ID);
    }

    private TourApiFestivalResponse.Item festivalItem(String contentId) {
        return new TourApiFestivalResponse.Item(
                contentId, "15", "하동 화개장터 벚꽃축제", "경남 하동군", "화개면", "055-000-1111",
                "127.7", "35.1", "festival.jpg", "20260705", "20260707", "EV", "EV01");
    }

    private FeignException feignError() {
        return new FeignException(500, "tour-api 5xx") {};
    }

    @Test
    @DisplayName("신규 축제를 행사 기간과 함께 저장한다")
    void collectFestivals_신규축제_저장() {
        given(tourApiClient.searchFestival(EVENT_FROM, "48", "850", 1, 100))
                .willReturn(festivalResponse(festivalItem()));
        given(travelContentRepository.findById(FESTIVAL_ID)).willReturn(Optional.empty());

        int collected = festivalCollectService.collectFestivals(REGION, EVENT_FROM);

        assertThat(collected).isEqualTo(1);

        ArgumentCaptor<TravelContent> captor = ArgumentCaptor.forClass(TravelContent.class);
        verify(travelContentRepository, times(1)).save(captor.capture());

        TravelContent saved = captor.getValue();
        assertThat(saved.getSourceContentId()).isEqualTo(FESTIVAL_ID);
        assertThat(saved.getContentTypeId()).isEqualTo("15");
        assertThat(saved.getTitle()).isEqualTo("하동 화개장터 벚꽃축제");
        assertThat(saved.getRegion()).isEqualTo(Region.HADONG);
        assertThat(saved.getDetail()).isNotNull();
        assertThat(saved.getDetail().getEventStartDate()).isEqualTo("20260705");
        assertThat(saved.getDetail().getEventEndDate()).isEqualTo("20260707");
    }

    @Test
    @DisplayName("축제 조회가 실패하면 예외를 전파하지 않고 저장하지 않는다")
    void collectFestivals_호출실패_저장없음() {
        given(tourApiClient.searchFestival(EVENT_FROM, "48", "850", 1, 100))
                .willThrow(feignError());

        int collected = festivalCollectService.collectFestivals(REGION, EVENT_FROM);

        assertThat(collected).isZero();
        verify(travelContentRepository, never()).save(any());
    }

    @Test
    @DisplayName("축제 응답이 오류 결과코드(HTTP 200)면 저장하지 않는다")
    void collectFestivals_오류코드_저장없음() {
        given(tourApiClient.searchFestival(EVENT_FROM, "48", "850", 1, 100))
                .willReturn(errorResponse());

        int collected = festivalCollectService.collectFestivals(REGION, EVENT_FROM);

        assertThat(collected).isZero();
        verify(travelContentRepository, never()).save(any());
    }

    @Test
    @DisplayName("한 축제의 저장이 실패해도 다음 축제를 저장하고 성공한 건만 센다")
    void continuesWithNextFestivalWhenUpsertFails() {
        // given
        given(tourApiClient.searchFestival(EVENT_FROM, "48", "850", 1, 100))
                .willReturn(festivalResponse(festivalItem("1"), festivalItem("2")));
        given(travelContentRepository.findById("1")).willThrow(new IllegalStateException("db"));
        given(travelContentRepository.findById("2")).willReturn(Optional.empty());

        // when
        int collected = festivalCollectService.collectFestivals(REGION, EVENT_FROM);

        // then
        assertThat(collected).isEqualTo(1);
        ArgumentCaptor<TravelContent> captor = ArgumentCaptor.forClass(TravelContent.class);
        verify(travelContentRepository, times(1)).save(captor.capture());
        assertThat(captor.getValue().getSourceContentId()).isEqualTo("2");
        verify(transactionTemplate, times(2)).execute(any());
    }

    @Test
    @DisplayName("신분류 코드가 없으면 기존 축제의 카테고리와 검수 값을 덮지 않는다")
    void keepsCategoryAndTraitsWhenLclsMissing() {
        TravelContent existing = TravelContent.builder()
                .sourceContentId(FESTIVAL_ID).contentTypeId("15").title("기존").region(Region.HADONG)
                .category(ContentCategory.CULTURE).build();
        ContentDetail detail = ContentDetail.builder().build();
        detail.updateTraits(WalkingLevel.EASY, IndoorOutdoor.INDOOR, Set.of(), null);
        existing.assignDetail(detail);
        TourApiFestivalResponse.Item item = new TourApiFestivalResponse.Item(
                FESTIVAL_ID, "15", "하동 공연", "경남 하동군", "화개면", "055-000-1111",
                "127.7", "35.1", "festival.jpg", "20260705", "20260707", null, null);
        given(tourApiClient.searchFestival(EVENT_FROM, "48", "850", 1, 100))
                .willReturn(festivalResponse(item));
        given(travelContentRepository.findById(FESTIVAL_ID)).willReturn(Optional.of(existing));

        festivalCollectService.collectFestivals(REGION, EVENT_FROM);

        assertThat(existing.getCategory()).isEqualTo(ContentCategory.CULTURE);
        verify(contentTraitService, never()).applyTraits(any(), any(), any());
    }

    @Test
    @DisplayName("신분류 코드가 있으면 그 코드로 카테고리를 정한다")
    void resolvesCategoryFromLcls() {
        TourApiFestivalResponse.Item item = new TourApiFestivalResponse.Item(
                FESTIVAL_ID, "15", "하동 공연", "경남 하동군", "화개면", "055-000-1111",
                "127.7", "35.1", "festival.jpg", "20260705", "20260707", "VE", "VE06");
        given(tourApiClient.searchFestival(EVENT_FROM, "48", "850", 1, 100))
                .willReturn(festivalResponse(item));
        given(travelContentRepository.findById(FESTIVAL_ID)).willReturn(Optional.empty());

        festivalCollectService.collectFestivals(REGION, EVENT_FROM);

        ArgumentCaptor<TravelContent> captor = ArgumentCaptor.forClass(TravelContent.class);
        verify(travelContentRepository).save(captor.capture());
        assertThat(captor.getValue().getCategory()).isEqualTo(ContentCategory.CULTURE);
    }

    private TourApiFestivalResponse errorResponse() {
        return new TourApiFestivalResponse(new TourApiFestivalResponse.Response(
                new TourApiFestivalResponse.Header("22", "LIMITED_NUMBER_OF_SERVICE_REQUESTS_EXCEEDS_ERROR"),
                new TourApiFestivalResponse.Body(new TourApiFestivalResponse.Items(List.of()), 0, 1, 0)));
    }

    private TourApiFestivalResponse pagedResponse(int totalCount, TourApiFestivalResponse.Item... items) {
        return new TourApiFestivalResponse(new TourApiFestivalResponse.Response(
                new TourApiFestivalResponse.Body(new TourApiFestivalResponse.Items(List.of(items)), 100, 1, totalCount)));
    }

    @Test
    @DisplayName("새 축제의 카테고리는 FESTIVAL이다")
    void newFestivalHasFestivalCategory() {
        given(tourApiClient.searchFestival(EVENT_FROM, "48", "850", 1, 100))
                .willReturn(festivalResponse(festivalItem()));
        given(travelContentRepository.findById(FESTIVAL_ID)).willReturn(Optional.empty());

        festivalCollectService.collectFestivals(REGION, EVENT_FROM);

        ArgumentCaptor<TravelContent> captor = ArgumentCaptor.forClass(TravelContent.class);
        verify(travelContentRepository).save(captor.capture());
        assertThat(captor.getValue().getCategory()).isEqualTo(ContentCategory.FESTIVAL);
    }

    @Test
    @DisplayName("카테고리가 null인 기존 축제는 FESTIVAL로 채운다")
    void fillsCategoryOfExistingNullFestival() {
        TravelContent existing = TravelContent.builder()
                .sourceContentId(FESTIVAL_ID).contentTypeId("15").title("기존").region(Region.HADONG).build();
        given(tourApiClient.searchFestival(EVENT_FROM, "48", "850", 1, 100))
                .willReturn(festivalResponse(festivalItem()));
        given(travelContentRepository.findById(FESTIVAL_ID)).willReturn(Optional.of(existing));

        festivalCollectService.collectFestivals(REGION, EVENT_FROM);

        assertThat(existing.getCategory()).isEqualTo(ContentCategory.FESTIVAL);
    }

    @Test
    @DisplayName("저장 전에 검수 값을 적용한다")
    void appliesTraitsToFestival() {
        given(tourApiClient.searchFestival(EVENT_FROM, "48", "850", 1, 100))
                .willReturn(festivalResponse(festivalItem()));
        given(travelContentRepository.findById(FESTIVAL_ID)).willReturn(Optional.empty());

        festivalCollectService.collectFestivals(REGION, EVENT_FROM);

        verify(contentTraitService, times(1)).applyTraits(any(), eq("EV"), eq("EV01"));
    }

    @Test
    @DisplayName("totalCount가 150이면 2페이지까지 읽는다")
    void readsAllFestivalPages() {
        given(tourApiClient.searchFestival(EVENT_FROM, "48", "850", 1, 100))
                .willReturn(pagedResponse(150, festivalItem()));
        given(tourApiClient.searchFestival(EVENT_FROM, "48", "850", 2, 100))
                .willReturn(pagedResponse(150, festivalItem()));
        given(travelContentRepository.findById(FESTIVAL_ID)).willReturn(Optional.empty());

        int collected = festivalCollectService.collectFestivals(REGION, EVENT_FROM);

        assertThat(collected).isEqualTo(2);
        verify(tourApiClient, times(2)).searchFestival(any(), any(), any(), org.mockito.ArgumentMatchers.anyInt(), org.mockito.ArgumentMatchers.anyInt());
    }
}
