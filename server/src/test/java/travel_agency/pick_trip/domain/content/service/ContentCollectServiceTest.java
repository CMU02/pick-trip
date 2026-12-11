package travel_agency.pick_trip.domain.content.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.BDDMockito.given;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;

import feign.FeignException;
import feign.Request;
import feign.RetryableException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.function.Consumer;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.transaction.support.TransactionTemplate;
import travel_agency.pick_trip.domain.content.client.TourApiClient;
import travel_agency.pick_trip.domain.content.client.dto.TourApiDetailCommonResponse;
import travel_agency.pick_trip.domain.content.client.dto.TourApiDetailImageResponse;
import travel_agency.pick_trip.domain.content.client.dto.TourApiDetailIntroResponse;
import travel_agency.pick_trip.domain.content.client.dto.TourApiListResponse;
import travel_agency.pick_trip.domain.content.entity.ContentCategory;
import travel_agency.pick_trip.domain.content.entity.TravelContent;
import travel_agency.pick_trip.domain.content.repository.TravelContentRepository;
import travel_agency.pick_trip.domain.region.Region;

@ExtendWith(MockitoExtension.class)
@DisplayName("ContentCollectService")
class ContentCollectServiceTest {

    @Mock private TourApiClient tourApiClient;
    @Mock private TravelContentRepository travelContentRepository;
    @Mock private TransactionTemplate transactionTemplate;
    @Mock private ContentTraitService contentTraitService;

    private ContentCollectService contentCollectService;

    private static final Region REGION = Region.HADONG; // areaCode=36, sigunguCode=18
    private static final String CONTENT_ID = "126508";

    @BeforeEach
    void setUp() {
        // ContentCollectMapper 는 순수 파싱 로직이므로 실제 인스턴스를 사용한다.
        contentCollectService = new ContentCollectService(
                tourApiClient, travelContentRepository, new ContentCollectMapper(), transactionTemplate,
                contentTraitService);
        // executeWithoutResult 는 콜백(영속화)을 즉시 실행하도록 스텁한다.
        lenient().doAnswer(inv -> {
            inv.getArgument(0, Consumer.class).accept(null);
            return null;
        }).when(transactionTemplate).executeWithoutResult(any());
    }

    // --- 테스트 헬퍼 ---

    private static final String LIST_MODIFIED_TIME = "20261201000000";

    private TourApiListResponse listResponse(TourApiListResponse.Item... items) {
        return listResponse(items.length, items);
    }

    private TourApiListResponse listResponse(int totalCount, TourApiListResponse.Item... items) {
        return new TourApiListResponse(new TourApiListResponse.Response(
                new TourApiListResponse.Body(new TourApiListResponse.Items(List.of(items)), 100, 1, totalCount)));
    }

    private TourApiListResponse.Item listItem() {
        return listItem(CONTENT_ID, LIST_MODIFIED_TIME);
    }

    private TourApiListResponse.Item listItem(String contentId, String modifiedtime) {
        return new TourApiListResponse.Item(
                contentId, "12", "화개장터", "경남 하동군", "화개면", "127.7", "35.1", "list.jpg", "list2.jpg",
                null, null, modifiedtime);
    }

    private TravelContent existingContent(String modifiedTime) {
        return TravelContent.builder()
                .sourceContentId(CONTENT_ID)
                .contentTypeId("12")
                .title("옛 제목")
                .region(Region.HADONG)
                .modifiedTime(modifiedTime)
                .build();
    }

    private TourApiDetailCommonResponse emptyCommonResponse() {
        return new TourApiDetailCommonResponse(new TourApiDetailCommonResponse.Response(
                new TourApiDetailCommonResponse.Body(new TourApiDetailCommonResponse.Items(List.of()))));
    }

    private TourApiDetailCommonResponse commonResponse() {
        return commonResponse(null, null, null);
    }

    private TourApiDetailCommonResponse commonResponse(String lclsSystm1, String lclsSystm2) {
        return commonResponse(lclsSystm1, lclsSystm2, null);
    }

    private TourApiDetailCommonResponse commonResponse(String lclsSystm1, String lclsSystm2, String lclsSystm3) {
        return new TourApiDetailCommonResponse(new TourApiDetailCommonResponse.Response(
                new TourApiDetailCommonResponse.Body(new TourApiDetailCommonResponse.Items(List.of(
                        new TourApiDetailCommonResponse.Item(
                                CONTENT_ID, "12", "화개장터", "경남 하동군 화개면", "탑리", "055-000-0000",
                                "http://hwagae.kr", "127.7", "35.1", "common.jpg", "지리산 자락의 전통 장터",
                                lclsSystm1, lclsSystm2, lclsSystm3, "36", "18"))))));
    }

    private TourApiDetailIntroResponse introResponse() {
        return new TourApiDetailIntroResponse(new TourApiDetailIntroResponse.Response(
                new TourApiDetailIntroResponse.Body(new TourApiDetailIntroResponse.Items(List.of(
                        new TourApiDetailIntroResponse.Item(
                                CONTENT_ID, "12", "09:00~18:00", "연중무휴", "가능",
                                // 14/15/28/38/39 타입 전용 필드 (관광지 응답에는 비어 온다)
                                null, null, null, null,
                                null,
                                null, null, null, null,
                                null, null, null, null,
                                null, null, null,
                                "무료", "가능", "불가"))))));
    }

    private TourApiDetailImageResponse imageResponse() {
        return new TourApiDetailImageResponse(new TourApiDetailImageResponse.Response(
                new TourApiDetailImageResponse.Body(new TourApiDetailImageResponse.Items(List.of(
                        new TourApiDetailImageResponse.Item(CONTENT_ID, "detail1.jpg", "전경"))))));
    }

    private void stubDetailCalls() {
        given(tourApiClient.getDetailCommon(CONTENT_ID)).willReturn(commonResponse());
        given(tourApiClient.getDetailIntro(CONTENT_ID, "12")).willReturn(introResponse());
        given(tourApiClient.getDetailImage(CONTENT_ID)).willReturn(imageResponse());
    }

    private FeignException feignError() {
        return new FeignException(500, "tour-api 5xx") {};
    }

    @Test
    @DisplayName("신규 콘텐츠를 상세 보강과 함께 저장한다")
    void collectRegion_신규콘텐츠_저장() {
        given(tourApiClient.getAreaBasedList("48", "850", "12", 1, 100))
                .willReturn(listResponse(listItem()));
        given(travelContentRepository.findById(CONTENT_ID)).willReturn(Optional.empty());
        stubDetailCalls();

        int collected = contentCollectService.collectRegion(REGION, new DetailCallBudget(10_000));

        assertThat(collected).isEqualTo(1);

        ArgumentCaptor<TravelContent> captor = ArgumentCaptor.forClass(TravelContent.class);
        verify(travelContentRepository, times(1)).save(captor.capture());

        TravelContent saved = captor.getValue();
        assertThat(saved.getSourceContentId()).isEqualTo(CONTENT_ID);
        assertThat(saved.getRegion()).isEqualTo(Region.HADONG);
        assertThat(saved.getSummary()).isEqualTo("지리산 자락의 전통 장터");
        assertThat(saved.getAddress()).isEqualTo("경남 하동군 화개면 탑리");
        assertThat(saved.getDetail()).isNotNull();
        assertThat(saved.getDetail().getUseTime()).isEqualTo("09:00~18:00");
        assertThat(saved.getImages()).hasSize(1);
        assertThat(saved.getImages().get(0).getImageUrl()).isEqualTo("detail1.jpg");
    }

    @Test
    @DisplayName("신분류체계 대분류 코드를 6종 category로 변환한다")
    void collectRegion_신분류체계_대분류_매핑() {
        given(tourApiClient.getAreaBasedList("48", "850", "12", 1, 100))
                .willReturn(listResponse(listItem()));
        given(travelContentRepository.findById(CONTENT_ID)).willReturn(Optional.empty());
        given(tourApiClient.getDetailCommon(CONTENT_ID)).willReturn(commonResponse("NA", "NA05"));
        given(tourApiClient.getDetailIntro(CONTENT_ID, "12")).willReturn(introResponse());
        given(tourApiClient.getDetailImage(CONTENT_ID)).willReturn(imageResponse());

        contentCollectService.collectRegion(REGION, new DetailCallBudget(10_000));

        ArgumentCaptor<TravelContent> captor = ArgumentCaptor.forClass(TravelContent.class);
        verify(travelContentRepository, times(1)).save(captor.capture());
        assertThat(captor.getValue().getCategory()).isEqualTo(ContentCategory.NATURE);
    }

    @Test
    @DisplayName("VE(문화관광) 중분류는 대분류 기본값 대신 개별 예외 매핑을 사용한다")
    void collectRegion_신분류체계_VE_예외매핑() {
        given(tourApiClient.getAreaBasedList("48", "850", "12", 1, 100))
                .willReturn(listResponse(listItem()));
        given(travelContentRepository.findById(CONTENT_ID)).willReturn(Optional.empty());
        given(tourApiClient.getDetailCommon(CONTENT_ID)).willReturn(commonResponse("VE", "VE03"));
        given(tourApiClient.getDetailIntro(CONTENT_ID, "12")).willReturn(introResponse());
        given(tourApiClient.getDetailImage(CONTENT_ID)).willReturn(imageResponse());

        contentCollectService.collectRegion(REGION, new DetailCallBudget(10_000));

        ArgumentCaptor<TravelContent> captor = ArgumentCaptor.forClass(TravelContent.class);
        verify(travelContentRepository, times(1)).save(captor.capture());
        // VE 대분류 기본값은 ATTRACTION 이지만 VE03(도시공원)은 NATURE 로 예외 매핑된다.
        assertThat(captor.getValue().getCategory()).isEqualTo(ContentCategory.NATURE);
    }

    @Test
    @DisplayName("신분류체계 코드가 없으면 ATTRACTION으로 대체한다")
    void collectRegion_신분류체계_코드없음_기본값() {
        given(tourApiClient.getAreaBasedList("48", "850", "12", 1, 100))
                .willReturn(listResponse(listItem()));
        given(travelContentRepository.findById(CONTENT_ID)).willReturn(Optional.empty());
        stubDetailCalls();

        contentCollectService.collectRegion(REGION, new DetailCallBudget(10_000));

        ArgumentCaptor<TravelContent> captor = ArgumentCaptor.forClass(TravelContent.class);
        verify(travelContentRepository, times(1)).save(captor.capture());
        assertThat(captor.getValue().getCategory()).isEqualTo(ContentCategory.ATTRACTION);
    }

    @Test
    @DisplayName("기존 콘텐츠는 상세 정보를 갱신한다")
    void collectRegion_기존콘텐츠_갱신() {
        TravelContent existing = TravelContent.builder()
                .sourceContentId(CONTENT_ID)
                .contentTypeId("12")
                .title("옛 제목")
                .region(Region.HADONG)
                .build();
        given(tourApiClient.getAreaBasedList("48", "850", "12", 1, 100))
                .willReturn(listResponse(listItem()));
        given(travelContentRepository.findById(CONTENT_ID)).willReturn(Optional.of(existing));
        stubDetailCalls();

        int collected = contentCollectService.collectRegion(REGION, new DetailCallBudget(10_000));

        assertThat(collected).isEqualTo(1);
        assertThat(existing.getTitle()).isEqualTo("화개장터");
        assertThat(existing.getDetail()).isNotNull();
        verify(travelContentRepository, times(1)).save(existing);
    }

    @Test
    @DisplayName("상세 보강이 실패하면 해당 콘텐츠를 건너뛰고 저장하지 않는다")
    void collectRegion_상세실패_건너뜀() {
        given(tourApiClient.getAreaBasedList("48", "850", "12", 1, 100))
                .willReturn(listResponse(listItem()));
        // 신규 콘텐츠(findById 기본값 empty)이므로 상세 실패 시 저장할 대상이 없다.
        given(tourApiClient.getDetailCommon(CONTENT_ID)).willThrow(feignError());

        int collected = contentCollectService.collectRegion(REGION, new DetailCallBudget(10_000));

        assertThat(collected).isZero();
        verify(travelContentRepository, never()).save(any());
    }

    @Test
    @DisplayName("목록 응답이 오류 결과코드(HTTP 200)면 해당 타입을 건너뛴다")
    void collectRegion_오류코드_건너뜀() {
        given(tourApiClient.getAreaBasedList(eq("48"), eq("850"), anyString(), eq(1), eq(100)))
                .willReturn(errorListResponse());

        int collected = contentCollectService.collectRegion(REGION, new DetailCallBudget(10_000));

        assertThat(collected).isZero();
        verify(travelContentRepository, never()).save(any());
    }

    @Test
    @DisplayName("목록 항목의 수정 시각을 콘텐츠에 저장한다")
    void storesModifiedTimeFromListItem() {
        // given
        given(tourApiClient.getAreaBasedList("48", "850", "12", 1, 100))
                .willReturn(listResponse(listItem(CONTENT_ID, "20261205123000")));
        given(travelContentRepository.findById(CONTENT_ID)).willReturn(Optional.empty());
        stubDetailCalls();

        // when
        contentCollectService.collectRegion(REGION, new DetailCallBudget(10_000));

        // then
        ArgumentCaptor<TravelContent> captor = ArgumentCaptor.forClass(TravelContent.class);
        verify(travelContentRepository, times(1)).save(captor.capture());
        assertThat(captor.getValue().getModifiedTime()).isEqualTo("20261205123000");
    }

    @Test
    @DisplayName("수정 시각이 그대로면 상세를 다시 받지 않고 검수 값만 적용한다")
    void skipsDetailCallsWhenModifiedTimeUnchanged() {
        // given
        TravelContent existing = existingContent(LIST_MODIFIED_TIME);
        given(tourApiClient.getAreaBasedList("48", "850", "12", 1, 100))
                .willReturn(listResponse(listItem()));
        given(travelContentRepository.findById(CONTENT_ID)).willReturn(Optional.of(existing));
        DetailCallBudget budget = new DetailCallBudget(10_000);

        // when
        int collected = contentCollectService.collectRegion(REGION, budget);

        // then
        assertThat(collected).isZero();
        assertThat(budget.remaining()).isEqualTo(10_000);
        verify(tourApiClient, never()).getDetailCommon(anyString());
        verify(contentTraitService, times(1)).applyTraits(existing, null, null);
        verify(travelContentRepository, times(1)).save(existing);
    }

    @Test
    @DisplayName("상세 호출이 실패해도 호출 수가 차감되어 상한에서 멈춘다")
    void stopsDetailCallsWhenBudgetExhaustedEvenIfCallsFail() {
        // given
        given(tourApiClient.getAreaBasedList("48", "850", "12", 1, 100))
                .willReturn(listResponse(
                        listItem("1", LIST_MODIFIED_TIME),
                        listItem("2", LIST_MODIFIED_TIME),
                        listItem("3", LIST_MODIFIED_TIME)));
        given(tourApiClient.getDetailCommon(anyString())).willThrow(feignError());
        DetailCallBudget budget = new DetailCallBudget(6);

        // when
        int collected = contentCollectService.collectRegion(REGION, budget);

        // then
        assertThat(collected).isZero();
        assertThat(budget.remaining()).isZero();
        verify(tourApiClient, times(2)).getDetailCommon(anyString());
        verify(travelContentRepository, never()).save(any());
    }

    @Test
    @DisplayName("신규 콘텐츠의 공통 정보가 비어 있으면 소개·이미지를 부르지 않고 저장하지 않는다")
    void doesNotSaveNewContentWhenCommonMissing() {
        // given
        given(tourApiClient.getAreaBasedList("48", "850", "12", 1, 100))
                .willReturn(listResponse(listItem()));
        given(travelContentRepository.findById(CONTENT_ID)).willReturn(Optional.empty());
        given(tourApiClient.getDetailCommon(CONTENT_ID)).willReturn(emptyCommonResponse());

        // when
        int collected = contentCollectService.collectRegion(REGION, new DetailCallBudget(10_000));

        // then
        assertThat(collected).isZero();
        verify(tourApiClient, never()).getDetailIntro(anyString(), anyString());
        verify(tourApiClient, never()).getDetailImage(anyString());
        verify(travelContentRepository, never()).save(any());
    }

    @Test
    @DisplayName("기존 콘텐츠의 공통 정보가 비어 있으면 수정 시각을 갱신하지 않아 다음 실행에 다시 받는다")
    void keepsModifiedTimeWhenCommonMissing() {
        // given
        TravelContent existing = existingContent(null);
        given(tourApiClient.getAreaBasedList("48", "850", "12", 1, 100))
                .willReturn(listResponse(listItem()));
        given(travelContentRepository.findById(CONTENT_ID)).willReturn(Optional.of(existing));
        given(tourApiClient.getDetailCommon(CONTENT_ID)).willReturn(emptyCommonResponse());
        given(tourApiClient.getDetailIntro(CONTENT_ID, "12")).willReturn(introResponse());

        // when
        contentCollectService.collectRegion(REGION, new DetailCallBudget(10_000));

        // then
        verify(travelContentRepository, times(1)).save(existing);
        assertThat(existing.getModifiedTime()).isNull();
        assertThat(existing.getDetail().getUseTime()).isEqualTo("09:00~18:00");
        verify(contentTraitService, times(1)).applyTraits(existing, null, null);
    }

    @Test
    @DisplayName("호출 상한이 소진돼도 기존 콘텐츠에는 검수 값을 적용한다")
    void appliesTraitsToExistingContentWhenBudgetExhausted() {
        // given
        TravelContent existing = existingContent(null);
        given(tourApiClient.getAreaBasedList("48", "850", "12", 1, 100))
                .willReturn(listResponse(listItem()));
        given(travelContentRepository.findById(CONTENT_ID)).willReturn(Optional.of(existing));

        // when
        int collected = contentCollectService.collectRegion(REGION, new DetailCallBudget(0));

        // then
        assertThat(collected).isZero();
        verify(tourApiClient, never()).getDetailCommon(anyString());
        verify(contentTraitService, times(1)).applyTraits(existing, null, null);
        verify(travelContentRepository, times(1)).save(existing);
    }

    @Test
    @DisplayName("전체 건수에 도달할 때까지 다음 페이지를 읽는다")
    void readsAllPagesUntilTotalCount() {
        // given
        given(tourApiClient.getAreaBasedList("48", "850", "12", 1, 100))
                .willReturn(listResponse(150, listItem("1", LIST_MODIFIED_TIME)));
        given(tourApiClient.getAreaBasedList("48", "850", "12", 2, 100))
                .willReturn(listResponse(150, listItem("2", LIST_MODIFIED_TIME)));

        // when
        contentCollectService.collectRegion(REGION, new DetailCallBudget(0));

        // then
        verify(tourApiClient).getAreaBasedList("48", "850", "12", 1, 100);
        verify(tourApiClient).getAreaBasedList("48", "850", "12", 2, 100);
        verify(tourApiClient, never()).getAreaBasedList("48", "850", "12", 3, 100);
    }

    @Test
    @DisplayName("첫 페이지로 전체 건수를 채우면 다음 페이지를 읽지 않는다")
    void stopsPagingWhenFirstPageCoversTotalCount() {
        // given
        given(tourApiClient.getAreaBasedList("48", "850", "12", 1, 100))
                .willReturn(listResponse(100, listItem("1", LIST_MODIFIED_TIME)));

        // when
        contentCollectService.collectRegion(REGION, new DetailCallBudget(0));

        // then
        verify(tourApiClient, never()).getAreaBasedList("48", "850", "12", 2, 100);
    }

    @Test
    @DisplayName("한 콘텐츠의 저장이 실패해도 다음 콘텐츠를 계속 수집한다")
    void continuesWithNextContentWhenSaveFails() {
        // given
        given(tourApiClient.getAreaBasedList("48", "850", "12", 1, 100))
                .willReturn(listResponse(
                        listItem("1", LIST_MODIFIED_TIME),
                        listItem("2", LIST_MODIFIED_TIME)));
        given(tourApiClient.getDetailCommon(anyString())).willReturn(commonResponse());
        given(tourApiClient.getDetailIntro(anyString(), eq("12"))).willReturn(introResponse());
        given(tourApiClient.getDetailImage(anyString())).willReturn(imageResponse());
        given(travelContentRepository.save(any()))
                .willThrow(new DataIntegrityViolationException("too long"))
                .willAnswer(inv -> inv.getArgument(0));

        // when
        int collected = contentCollectService.collectRegion(REGION, new DetailCallBudget(10_000));

        // then
        assertThat(collected).isEqualTo(1);
        verify(tourApiClient).getDetailCommon("2");
        verify(travelContentRepository, times(2)).save(any());
    }

    @Test
    @DisplayName("재시도 대상 실패가 나면 이번 실행의 남은 상세 호출을 멈춘다")
    void stopsAllDetailCallsAfterRetryableFailure() {
        // given
        given(tourApiClient.getAreaBasedList("48", "850", "12", 1, 100))
                .willReturn(listResponse(
                        listItem("1", LIST_MODIFIED_TIME),
                        listItem("2", LIST_MODIFIED_TIME)));
        given(tourApiClient.getDetailCommon("1")).willThrow(retryableError());
        DetailCallBudget budget = new DetailCallBudget(10_000);

        // when
        int collected = contentCollectService.collectRegion(REGION, budget);

        // then
        assertThat(collected).isZero();
        assertThat(budget.remaining()).isZero();
        verify(tourApiClient, never()).getDetailCommon("2");
    }

    @Test
    @DisplayName("공통 정보가 오류 결과코드(HTTP 200)면 소개·이미지를 부르지 않고 신규 콘텐츠를 저장하지 않는다")
    void skipsNewContentWhenCommonIsErrorResponse() {
        // given
        given(tourApiClient.getAreaBasedList("48", "850", "12", 1, 100))
                .willReturn(listResponse(listItem()));
        given(travelContentRepository.findById(CONTENT_ID)).willReturn(Optional.empty());
        given(tourApiClient.getDetailCommon(CONTENT_ID)).willReturn(errorCommonResponse());

        // when
        int collected = contentCollectService.collectRegion(REGION, new DetailCallBudget(10_000));

        // then
        assertThat(collected).isZero();
        verify(tourApiClient, never()).getDetailIntro(anyString(), anyString());
        verify(tourApiClient, never()).getDetailImage(anyString());
        verify(travelContentRepository, never()).save(any());
    }

    @Test
    @DisplayName("소개 정보가 오류 결과코드면 수정 시각을 갱신하지 않고 검수 값만 적용한다")
    void keepsModifiedTimeWhenIntroIsErrorResponse() {
        // given
        TravelContent existing = existingContent("20250101000000");
        given(tourApiClient.getAreaBasedList("48", "850", "12", 1, 100))
                .willReturn(listResponse(listItem()));
        given(travelContentRepository.findById(CONTENT_ID)).willReturn(Optional.of(existing));
        given(tourApiClient.getDetailCommon(CONTENT_ID)).willReturn(commonResponse());
        given(tourApiClient.getDetailIntro(CONTENT_ID, "12")).willReturn(errorIntroResponse());

        // when
        int collected = contentCollectService.collectRegion(REGION, new DetailCallBudget(10_000));

        // then
        assertThat(collected).isZero();
        assertThat(existing.getModifiedTime()).isEqualTo("20250101000000");
        assertThat(existing.getTitle()).isEqualTo("옛 제목");
        verify(contentTraitService, times(1)).applyTraits(existing, null, null);
        verify(travelContentRepository, times(1)).save(existing);
        verify(tourApiClient, never()).getDetailImage(anyString());
    }

    @Test
    @DisplayName("한 콘텐츠의 DB 조회가 실패해도 다음 콘텐츠를 처리한다")
    void continuesWithNextContentWhenLookupFails() {
        // given
        given(tourApiClient.getAreaBasedList("48", "850", "12", 1, 100))
                .willReturn(listResponse(
                        listItem("1", LIST_MODIFIED_TIME),
                        listItem("2", LIST_MODIFIED_TIME)));
        given(travelContentRepository.findById("1")).willThrow(new IllegalStateException("db"));
        given(travelContentRepository.findById("2")).willReturn(Optional.empty());
        given(tourApiClient.getDetailCommon("2")).willReturn(commonResponse());
        given(tourApiClient.getDetailIntro("2", "12")).willReturn(introResponse());
        given(tourApiClient.getDetailImage("2")).willReturn(imageResponse());

        // when
        int collected = contentCollectService.collectRegion(REGION, new DetailCallBudget(10_000));

        // then
        assertThat(collected).isEqualTo(1);
        verify(tourApiClient, never()).getDetailCommon("1");
    }

    @Test
    @DisplayName("신분류체계 코드가 없는 축제(15)는 FESTIVAL로 분류한다")
    void festivalTypeWithoutLclsHasFestivalCategory() {
        // given
        // 다른 타입(12 등) 목록 호출은 null(빈 목록)로 두도록 lenient 로 스텁한다.
        lenient().when(tourApiClient.getAreaBasedList("48", "850", "15", 1, 100))
                .thenReturn(listResponse(new TourApiListResponse.Item(
                        CONTENT_ID, "15", "벚꽃축제", "경남 하동군", "화개면", "127.7", "35.1", null, null,
                        null, null, LIST_MODIFIED_TIME)));
        given(travelContentRepository.findById(CONTENT_ID)).willReturn(Optional.empty());
        given(tourApiClient.getDetailCommon(CONTENT_ID)).willReturn(new TourApiDetailCommonResponse(
                new TourApiDetailCommonResponse.Response(new TourApiDetailCommonResponse.Body(
                        new TourApiDetailCommonResponse.Items(List.of(new TourApiDetailCommonResponse.Item(
                                CONTENT_ID, "15", "벚꽃축제", "경남 하동군", null, null, null, "127.7", "35.1",
                                null, "벚꽃 축제", null, null, null, "48", "850")))))));
        given(tourApiClient.getDetailIntro(CONTENT_ID, "15")).willReturn(introResponse());
        given(tourApiClient.getDetailImage(CONTENT_ID)).willReturn(imageResponse());

        // when
        contentCollectService.collectRegion(REGION, new DetailCallBudget(10_000));

        // then
        ArgumentCaptor<TravelContent> captor = ArgumentCaptor.forClass(TravelContent.class);
        verify(travelContentRepository, times(1)).save(captor.capture());
        assertThat(captor.getValue().getCategory()).isEqualTo(ContentCategory.FESTIVAL);
    }

    private TourApiDetailCommonResponse errorCommonResponse() {
        return new TourApiDetailCommonResponse(new TourApiDetailCommonResponse.Response(
                new TourApiDetailCommonResponse.Header("22", "LIMITED_NUMBER_OF_SERVICE_REQUESTS_EXCEEDS_ERROR"),
                new TourApiDetailCommonResponse.Body(new TourApiDetailCommonResponse.Items(List.of()))));
    }

    private TourApiDetailIntroResponse errorIntroResponse() {
        return new TourApiDetailIntroResponse(new TourApiDetailIntroResponse.Response(
                new TourApiDetailIntroResponse.Header("22", "LIMITED_NUMBER_OF_SERVICE_REQUESTS_EXCEEDS_ERROR"),
                new TourApiDetailIntroResponse.Body(new TourApiDetailIntroResponse.Items(List.of()))));
    }

    private RetryableException retryableError() {
        Request request = Request.create(Request.HttpMethod.GET, "/detailCommon2", Map.of(), null,
                StandardCharsets.UTF_8, null);
        return new RetryableException(503, "tour-api 503", Request.HttpMethod.GET, (Long) null, request);
    }

    private TourApiListResponse errorListResponse() {
        return new TourApiListResponse(new TourApiListResponse.Response(
                new TourApiListResponse.Header("30", "SERVICE_KEY_IS_NOT_REGISTERED_ERROR"),
                new TourApiListResponse.Body(new TourApiListResponse.Items(List.of()), 0, 1, 0)));
    }
}
