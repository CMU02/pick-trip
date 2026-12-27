package travel_agency.pick_trip.domain.content.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyDouble;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.BDDMockito.given;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import travel_agency.pick_trip.domain.content.adapter.TourApiContentAdapter;
import travel_agency.pick_trip.domain.content.dto.request.ContentListRequest;
import travel_agency.pick_trip.domain.content.dto.response.ContentDetailResponse;
import travel_agency.pick_trip.domain.content.dto.response.ContentListResponse;
import travel_agency.pick_trip.domain.content.dto.response.ContentSummaryResponse;
import travel_agency.pick_trip.domain.content.dto.response.NearbyContentResponse;
import travel_agency.pick_trip.domain.content.dto.response.VisitorStatsResponse;
import travel_agency.pick_trip.domain.content.entity.ContentCategory;
import travel_agency.pick_trip.domain.content.entity.ContentDetail;
import travel_agency.pick_trip.domain.content.entity.DataStatus;
import travel_agency.pick_trip.domain.content.entity.TravelContent;
import travel_agency.pick_trip.domain.content.repository.ContentDetailRepository;
import travel_agency.pick_trip.domain.content.repository.TravelContentRepository;
import travel_agency.pick_trip.domain.content.repository.projection.NearbyContentProjection;
import travel_agency.pick_trip.domain.region.Region;
import travel_agency.pick_trip.gloal.error.ErrorCode;
import travel_agency.pick_trip.gloal.error.exception.ContentException;

@ExtendWith({MockitoExtension.class, OutputCaptureExtension.class})
@DisplayName("ContentService")
class ContentServiceTest {

    @Mock private TourApiContentAdapter adapter;
    @Mock private TravelContentRepository travelContentRepository;
    @Mock private ContentDetailRepository contentDetailRepository;
    @Mock private RoadDistanceResolver roadDistanceResolver;
    @Mock private VisitorStatsService visitorStatsService;
    @Mock private RepresentativeImages representativeImages;
    @Mock private StoredContents storedContents;
    @InjectMocks private ContentService contentService;

    @Nested
    @DisplayName("getContents")
    class GetContents {

        @Test
        @DisplayName("유효한 region으로 요청하면 ContentListResponse를 반환한다")
        void validRegion_returnsContentListResponse() {
            // given
            ContentListRequest request = new ContentListRequest("HADONG", null, null, null, null, 0, 20);
            ContentListResponse expected = new ContentListResponse(1, 0, 20, List.of(
                    new ContentSummaryResponse("123", "쌍계사", 12, "경상남도 하동군", "https://img.jpg", 35.27, 127.58,
                            ContentCategory.ATTRACTION, null, false, "HADONG", null)
            ));
            given(adapter.fetchList(request, Region.HADONG)).willReturn(expected);

            // when
            ContentListResponse result = contentService.getContents(request);

            // then
            assertThat(result.totalCount()).isEqualTo(1);
            assertThat(result.items().get(0).title()).isEqualTo("쌍계사");
        }

        @Test
        @DisplayName("지원하지 않는 region이면 CONTENT_INVALID_REGION 예외를 던진다")
        void invalidRegion_throwsContentInvalidRegion() {
            // given
            ContentListRequest request = new ContentListRequest("INVALID", null, null, null, null, 0, 20);

            // when & then
            assertThatThrownBy(() -> contentService.getContents(request))
                    .isInstanceOf(ContentException.class)
                    .extracting("errorCode")
                    .isEqualTo(ErrorCode.CONTENT_INVALID_REGION);
        }
    }

    @Nested
    @DisplayName("getContentDetail")
    class GetContentDetail {

        @Test
        @DisplayName("유효한 contentId로 상세 조회 시 ContentDetailResponse를 반환한다")
        void validContentId_returnsContentDetailResponse() {
            // given
            ContentDetailResponse expected = new ContentDetailResponse(
                    "2741429", "쌍계사", 12, "경상남도 하동군", "055-883-1901", "http://ssanggyesa.net",
                    35.27, 127.58, "한국의 4대 총림", "03:00~18:00", "연중무휴",
                    "가능", "성인 3,000원", "불가", "불가",
                    "약 2시간", null, "TourAPI", List.of(),
                    ContentCategory.CULTURE, true, "HADONG", null
            );
            given(adapter.fetchDetail("2741429")).willReturn(expected);

            // when
            ContentDetailResponse result = contentService.getContentDetail("2741429");

            // then
            assertThat(result.contentId()).isEqualTo("2741429");
            assertThat(result.title()).isEqualTo("쌍계사");
            assertThat(result.eventStartDate()).isNull();
            assertThat(result.eventEndDate()).isNull();
        }

        private ContentDetailResponse detail() {
            return new ContentDetailResponse("1", "축제", 15, null, null, null, 35.0, 127.0, null, null, null, null, null,
                    null, null, null, null, "TourAPI", List.of(), ContentCategory.FESTIVAL, false, "HADONG", null);
        }

        private ContentDetail eventRow(String start, String end) {
            ContentDetail row = ContentDetail.builder().build();
            row.updateEventPeriod(start, end);
            return row;
        }

        @Test
        @DisplayName("수집한 축제 기간(yyyyMMdd)을 날짜로 바꿔 붙이고, 해석할 수 없는 값은 비운다")
        void eventPeriod_convertedFromStoredText() {
            // given
            given(adapter.fetchDetail("1")).willReturn(detail());

            // when & then
            given(contentDetailRepository.findById("1")).willReturn(Optional.of(eventRow("20270501", "20270505")));
            ContentDetailResponse result = contentService.getContentDetail("1");
            assertThat(result.eventStartDate()).isEqualTo(LocalDate.of(2027, 5, 1));
            assertThat(result.eventEndDate()).isEqualTo(LocalDate.of(2027, 5, 5));

            for (String bad : java.util.Arrays.asList(null, "", " ", "20270230", "2027-05-01", "5월")) {
                given(contentDetailRepository.findById("1")).willReturn(Optional.of(eventRow(bad, "20270505")));
                ContentDetailResponse partial = contentService.getContentDetail("1");
                assertThat(partial.eventStartDate()).as("stored=%s", bad).isNull();
                assertThat(partial.eventEndDate()).isEqualTo(LocalDate.of(2027, 5, 5));
            }
        }

        @Test
        @DisplayName("축제 기간 조회가 실패해도 상세는 그대로 돌려준다")
        void eventPeriodLookupFails_detailStillReturned() {
            // given
            given(adapter.fetchDetail("1")).willReturn(detail());
            given(contentDetailRepository.findById("1")).willThrow(new IllegalStateException("db down"));

            // when
            ContentDetailResponse result = contentService.getContentDetail("1");

            // then
            assertThat(result.title()).isEqualTo("축제");
            assertThat(result.eventStartDate()).isNull();
        }

        @Test
        @DisplayName("보조 정보 조회가 실패해도 예외 메시지의 SQL 원문을 로그에 남기지 않는다")
        void auxiliaryLookupFails_logsNoSql(CapturedOutput output) {
            // given
            String message = "JDBC exception executing SQL [select secret_column from content_detail]";
            given(adapter.fetchDetail("1")).willReturn(detail());
            given(visitorStatsService.findByContentIds(any(), any())).willThrow(new IllegalStateException(message));
            given(contentDetailRepository.findById("1")).willThrow(new IllegalStateException(message));

            // when
            contentService.getContentDetail("1");

            // then
            assertThat(output).contains("[축제 기간] 조회 실패", "[관광객수] 지표 조회 실패", "IllegalStateException")
                    .doesNotContain("secret_column", "executing SQL");
        }
    }

    @Nested
    @DisplayName("관광공사 API 실패")
    class ProviderFailure {

        private final ContentListRequest request = new ContentListRequest("HADONG", null, "쌍계사", null, null, 0, 20);
        private final ContentException providerFailed = new ContentException(ErrorCode.CONTENT_PROVIDER_FAILED);

        @Test
        @DisplayName("저장된 장소로 대신한 사실을 남기되 검색어는 남기지 않는다")
        void logsFallbackWithoutKeyword(CapturedOutput output) {
            // given
            ContentListResponse stored = new ContentListResponse(1, 0, 20, List.of());
            given(adapter.fetchList(request, Region.HADONG)).willThrow(providerFailed);
            given(storedContents.findList(request, Region.HADONG)).willReturn(Optional.of(stored));

            // when
            ContentListResponse result = contentService.getContents(request);

            // then
            assertThat(result).isEqualTo(stored);
            assertThat(output).contains("저장된 장소로 대신합니다: 목록 region=HADONG page=0").doesNotContain("쌍계사");
        }

        @Test
        @DisplayName("DB 조회까지 실패하면 원래 오류를 내고 SQL 원문은 남기지 않는다")
        void storedLookupFails_throwsOriginal(CapturedOutput output) {
            // given
            given(adapter.fetchDetail("1")).willThrow(providerFailed);
            given(storedContents.findDetail("1")).willThrow(new IllegalStateException("executing SQL [select x]"));

            // when & then
            assertThatThrownBy(() -> contentService.getContentDetail("1")).isSameAs(providerFailed);
            assertThat(output).contains("저장된 장소 조회 실패").doesNotContain("executing SQL");
        }

        @Test
        @DisplayName("관광공사가 없는 장소라고 답하면 저장된 장소로 대신하지 않는다")
        void notFound_isNotReplaced() {
            // given
            given(adapter.fetchDetail("1")).willThrow(new ContentException(ErrorCode.CONTENT_NOT_FOUND));

            // when & then
            assertThatThrownBy(() -> contentService.getContentDetail("1"))
                    .extracting("errorCode").isEqualTo(ErrorCode.CONTENT_NOT_FOUND);
            verify(storedContents, never()).findDetail(any());
        }
    }

    @Nested
    @DisplayName("getNearbyContents")
    class GetNearbyContents {

        private static final String ORIGIN_ID = "126508";

        private TravelContent origin(Double latitude, Double longitude) {
            return TravelContent.builder()
                    .sourceContentId(ORIGIN_ID)
                    .title("화개장터")
                    .region(Region.HADONG)
                    .latitude(latitude)
                    .longitude(longitude)
                    .dataStatus(DataStatus.ACTIVE)
                    .build();
        }

        private ContentDetailResponse detailAt(double latitude, double longitude) {
            return new ContentDetailResponse(
                    ORIGIN_ID, "화개장터", 12, "경상남도 하동군", null, null,
                    latitude, longitude, null, null, null, null, null, null, null,
                    null, null, "TourAPI", List.of(), ContentCategory.ATTRACTION, false, "HADONG", null);
        }

        private NearbyContentResponse.NearbyContentItem remoteItem(String id, double distanceKm) {
            return new NearbyContentResponse.NearbyContentItem(
                    id, "주변 " + id, "12", "하동군", null, 35.1, 127.5,
                    ContentCategory.ATTRACTION, null, "HADONG", distanceKm);
        }

        /** 도로 거리 재정렬은 RoadDistanceResolverTest 가 검증한다. 여기서는 후보를 그대로 통과시킨다. */
        private void stubRoadPassthrough() {
            given(roadDistanceResolver.resolve(anyDouble(), anyDouble(), any(), anyInt()))
                    .willAnswer(invocation -> invocation.getArgument(2));
        }

        @Test
        @DisplayName("로컬 기준 콘텐츠 좌표로 조회한 주변 행이 있으면 LOCAL 소스로 거리순 매핑해 반환한다")
        void localOriginWithNeighbors_returnsLocalSource() {
            // given
            given(travelContentRepository.findById(ORIGIN_ID))
                    .willReturn(Optional.of(origin(35.1234, 127.5678)));
            given(travelContentRepository.findNearby(eq(ORIGIN_ID), anyDouble(), anyDouble(), anyDouble(), anyInt()))
                    .willReturn(List.of(
                            row("222", "최참판댁", "12", "하동군 악양면", "https://img/222.jpg",
                                    35.13, 127.57, "CULTURE", "박경리 토지 배경", "HADONG", 0.98765),
                            row("333", "평사리 들판", "12", "하동군 악양면", null,
                                    35.20, 127.60, null, null, "HADONG", 4.111)
                    ));
            stubRoadPassthrough();

            // when
            NearbyContentResponse result = contentService.getNearbyContents(ORIGIN_ID, 5.0, 10);

            // then
            assertThat(result.source()).isEqualTo(NearbyContentResponse.NearbySource.LOCAL);
            assertThat(result.originContentId()).isEqualTo(ORIGIN_ID);
            assertThat(result.items()).hasSize(2);
            assertThat(result.items().get(0).contentId()).isEqualTo("222");
            assertThat(result.items().get(0).category()).isEqualTo(ContentCategory.CULTURE);
            assertThat(result.items().get(0).distanceKm()).isEqualTo(0.99);
            assertThat(result.items().get(1).category()).isNull();
            assertThat(result.items().get(1).distanceKm()).isEqualTo(4.11);
        }

        @Test
        @DisplayName("radius와 size가 상한을 넘으면 각각 20km, 30개로 잘라 조회한다")
        void radiusAndSizeClampedToMax() {
            // given
            given(travelContentRepository.findById(ORIGIN_ID))
                    .willReturn(Optional.of(origin(35.1234, 127.5678)));
            given(travelContentRepository.findNearby(any(), anyDouble(), anyDouble(), anyDouble(), anyInt()))
                    .willReturn(List.of(
                            row("222", "x", "12", "a", null, 35.1, 127.5, null, null, "HADONG", 1.0)));

            // when
            NearbyContentResponse result = contentService.getNearbyContents(ORIGIN_ID, 999.0, 999);

            // then
            verify(travelContentRepository).findNearby(ORIGIN_ID, 35.1234, 127.5678, 20.0, 30);
            assertThat(result.radiusKm()).isEqualTo(20.0);
        }

        @Test
        @DisplayName("radius와 size가 0 이하이면 기본값 5km, 10개로 조회한다")
        void nonPositiveRadiusAndSizeFallBackToDefaults() {
            // given
            given(travelContentRepository.findById(ORIGIN_ID))
                    .willReturn(Optional.of(origin(35.1234, 127.5678)));
            given(travelContentRepository.findNearby(any(), anyDouble(), anyDouble(), anyDouble(), anyInt()))
                    .willReturn(List.of(
                            row("222", "x", "12", "a", null, 35.1, 127.5, null, null, "HADONG", 1.0)));

            // when
            contentService.getNearbyContents(ORIGIN_ID, 0.0, 0);

            // then
            verify(travelContentRepository).findNearby(ORIGIN_ID, 35.1234, 127.5678, 5.0, 10);
        }

        @Test
        @DisplayName("로컬 기준 콘텐츠는 있으나 주변 로컬 행이 없으면 TourAPI 폴백 결과를 TOURAPI 소스로 반환한다")
        void localOriginButNoLocalNeighbors_fallsBackToTourApi() {
            // given
            given(travelContentRepository.findById(ORIGIN_ID))
                    .willReturn(Optional.of(origin(35.1234, 127.5678)));
            given(travelContentRepository.findNearby(eq(ORIGIN_ID), anyDouble(), anyDouble(), anyDouble(), anyInt()))
                    .willReturn(List.of());
            given(adapter.fetchNearby(ORIGIN_ID, 35.1234, 127.5678, 5.0, 10))
                    .willReturn(List.of(remoteItem("999", 2.5)));
            stubRoadPassthrough();

            // when
            NearbyContentResponse result = contentService.getNearbyContents(ORIGIN_ID, 5.0, 10);

            // then
            assertThat(result.source()).isEqualTo(NearbyContentResponse.NearbySource.TOURAPI);
            assertThat(result.items()).extracting("contentId").containsExactly("999");
        }

        @Test
        @DisplayName("기준 콘텐츠가 로컬에 없으면 TourAPI 상세로 좌표를 확보해 폴백한다")
        void originNotInLocalDb_resolvesCoordinatesFromDetailAndFallsBack() {
            // given
            given(travelContentRepository.findById(ORIGIN_ID)).willReturn(Optional.empty());
            given(adapter.fetchDetail(ORIGIN_ID)).willReturn(detailAt(35.15, 127.55));
            given(adapter.fetchNearby(ORIGIN_ID, 35.15, 127.55, 5.0, 10))
                    .willReturn(List.of(remoteItem("999", 1.0)));
            stubRoadPassthrough();

            // when
            NearbyContentResponse result = contentService.getNearbyContents(ORIGIN_ID, 5.0, 10);

            // then
            assertThat(result.source()).isEqualTo(NearbyContentResponse.NearbySource.TOURAPI);
            assertThat(result.items()).hasSize(1);
            verify(travelContentRepository, never())
                    .findNearby(any(), anyDouble(), anyDouble(), anyDouble(), anyInt());
        }

        @Test
        @DisplayName("로컬에 없고 TourAPI 상세도 해당 콘텐츠를 모르면 CONTENT_NOT_FOUND를 전파한다")
        void originNotInLocalDb_andDetailNotFound_propagatesContentNotFound() {
            // given
            given(travelContentRepository.findById(ORIGIN_ID)).willReturn(Optional.empty());
            given(adapter.fetchDetail(ORIGIN_ID))
                    .willThrow(new ContentException(ErrorCode.CONTENT_NOT_FOUND));

            // when & then
            assertThatThrownBy(() -> contentService.getNearbyContents(ORIGIN_ID, 5.0, 10))
                    .isInstanceOf(ContentException.class)
                    .extracting("errorCode")
                    .isEqualTo(ErrorCode.CONTENT_NOT_FOUND);
        }

        @Test
        @DisplayName("로컬 좌표가 없으면 TourAPI 상세 좌표로 폴백한다")
        void localOriginWithoutCoordinates_resolvesFromDetailAndFallsBack() {
            // given
            given(travelContentRepository.findById(ORIGIN_ID))
                    .willReturn(Optional.of(origin(null, null)));
            given(adapter.fetchDetail(ORIGIN_ID)).willReturn(detailAt(35.15, 127.55));
            given(adapter.fetchNearby(ORIGIN_ID, 35.15, 127.55, 5.0, 10))
                    .willReturn(List.of(remoteItem("999", 1.0)));
            stubRoadPassthrough();

            // when
            NearbyContentResponse result = contentService.getNearbyContents(ORIGIN_ID, 5.0, 10);

            // then
            assertThat(result.source()).isEqualTo(NearbyContentResponse.NearbySource.TOURAPI);
        }

        @Test
        @DisplayName("로컬·TourAPI 상세 모두 좌표가 없으면 CONTENT_LOCATION_UNKNOWN을 던진다")
        void neitherLocalNorDetailHasCoordinates_throwsLocationUnknown() {
            // given
            given(travelContentRepository.findById(ORIGIN_ID))
                    .willReturn(Optional.of(origin(null, null)));
            given(adapter.fetchDetail(ORIGIN_ID)).willReturn(detailAt(0.0, 0.0));

            // when & then
            assertThatThrownBy(() -> contentService.getNearbyContents(ORIGIN_ID, 5.0, 10))
                    .isInstanceOf(ContentException.class)
                    .extracting("errorCode")
                    .isEqualTo(ErrorCode.CONTENT_LOCATION_UNKNOWN);
        }

        @Test
        @DisplayName("기준 콘텐츠 좌표가 (0, 0)이면 TourAPI 상세 좌표로 폴백을 시도한다")
        void originAtNullIsland_resolvesFromDetail() {
            // given
            given(travelContentRepository.findById(ORIGIN_ID))
                    .willReturn(Optional.of(origin(0.0, 0.0)));
            given(adapter.fetchDetail(ORIGIN_ID)).willReturn(detailAt(35.15, 127.55));
            given(adapter.fetchNearby(ORIGIN_ID, 35.15, 127.55, 5.0, 10)).willReturn(List.of());

            // when
            NearbyContentResponse result = contentService.getNearbyContents(ORIGIN_ID, 5.0, 10);

            // then
            assertThat(result.source()).isEqualTo(NearbyContentResponse.NearbySource.TOURAPI);
            assertThat(result.items()).isEmpty();
        }

        @Test
        @DisplayName("TourAPI 폴백 결과가 비어도 200 응답으로 빈 목록을 TOURAPI 소스로 반환한다")
        void tourApiFallbackEmpty_returnsEmptyItems() {
            // given
            given(travelContentRepository.findById(ORIGIN_ID)).willReturn(Optional.empty());
            given(adapter.fetchDetail(ORIGIN_ID)).willReturn(detailAt(35.15, 127.55));
            given(adapter.fetchNearby(ORIGIN_ID, 35.15, 127.55, 5.0, 10)).willReturn(List.of());

            // when
            NearbyContentResponse result = contentService.getNearbyContents(ORIGIN_ID, 5.0, 10);

            // then
            assertThat(result.items()).isEmpty();
            assertThat(result.source()).isEqualTo(NearbyContentResponse.NearbySource.TOURAPI);
        }

        @Test
        @DisplayName("후보를 기준 좌표와 함께 RoadDistanceResolver 로 넘기고, 재정렬된 결과를 응답으로 반환한다")
        void passesCandidatesThroughRoadResolver() {
            // given
            given(travelContentRepository.findById(ORIGIN_ID))
                    .willReturn(Optional.of(origin(35.1234, 127.5678)));
            given(travelContentRepository.findNearby(eq(ORIGIN_ID), anyDouble(), anyDouble(), anyDouble(), anyInt()))
                    .willReturn(List.of(
                            row("222", "가", "12", "주소", null, 35.13, 127.57, null, null, "HADONG", 1.0),
                            row("333", "나", "12", "주소", null, 35.20, 127.60, null, null, "HADONG", 2.0)
                    ));
            // resolver 가 도로 거리로 순서를 뒤집었다고 가정
            given(roadDistanceResolver.resolve(eq(35.1234), eq(127.5678), any(), eq(10)))
                    .willReturn(List.of(remoteItem("333", 1.2), remoteItem("222", 3.4)));

            // when
            NearbyContentResponse result = contentService.getNearbyContents(ORIGIN_ID, 5.0, 10);

            // then
            assertThat(result.items()).extracting("contentId").containsExactly("333", "222");
        }

        private NearbyContentProjection row(
                String id, String title, String contentTypeId, String address, String firstImage,
                double latitude, double longitude, String category, String summary, String region, double distanceKm
        ) {
            return new NearbyContentProjection() {
                @Override public String getSourceContentId() { return id; }
                @Override public String getContentTypeId() { return contentTypeId; }
                @Override public String getTitle() { return title; }
                @Override public String getAddress() { return address; }
                @Override public String getFirstImage() { return firstImage; }
                @Override public Double getLatitude() { return latitude; }
                @Override public Double getLongitude() { return longitude; }
                @Override public String getCategory() { return category; }
                @Override public String getSummary() { return summary; }
                @Override public String getRegion() { return region; }
                @Override public Double getDistanceKm() { return distanceKm; }
            };
        }
    }

    @Nested
    @DisplayName("visitorStats 붙이기")
    class VisitorStats {

        private static final VisitorStatsResponse STATS = new VisitorStatsResponse(
                180_000L, 2_950L, "2026-05~2026-06", "한국관광공사 지역별 방문자수",
                LocalDate.of(2026, 6, 30), true);

        private ContentDetailResponse detail() {
            return new ContentDetailResponse(
                    "2741429", "쌍계사", 12, "경상남도 하동군", null, null, 35.27, 127.58, null,
                    null, null, null, null, null, null, null, null, "TourAPI", List.of(),
                    ContentCategory.CULTURE, true, "HADONG", null);
        }

        @Test
        @DisplayName("상세 응답에 관광객수 지표를 붙인다")
        void 상세_지표부착() {
            // given
            given(adapter.fetchDetail("2741429")).willReturn(detail());
            given(visitorStatsService.findByContentIds(Region.HADONG, List.of("2741429")))
                    .willReturn(Map.of("2741429", STATS));

            // when
            ContentDetailResponse result = contentService.getContentDetail("2741429");

            // then
            assertThat(result.visitorStats()).isEqualTo(STATS);
            assertThat(result.visitorStats().approximate()).isTrue();
        }

        @Test
        @DisplayName("지표가 없으면 visitorStats 를 null 로 둔다")
        void 상세_지표없음_null() {
            // given
            given(adapter.fetchDetail("2741429")).willReturn(detail());
            given(visitorStatsService.findByContentIds(Region.HADONG, List.of("2741429")))
                    .willReturn(Map.of());

            // when
            ContentDetailResponse result = contentService.getContentDetail("2741429");

            // then
            assertThat(result.visitorStats()).isNull();
        }

        @Test
        @DisplayName("지표 조회가 실패해도 콘텐츠 응답은 정상 반환한다")
        void 상세_지표조회실패_응답유지() {
            // given
            given(adapter.fetchDetail("2741429")).willReturn(detail());
            given(visitorStatsService.findByContentIds(any(), any()))
                    .willThrow(new RuntimeException("visitor stats down"));

            // when
            ContentDetailResponse result = contentService.getContentDetail("2741429");

            // then
            assertThat(result.contentId()).isEqualTo("2741429");
            assertThat(result.visitorStats()).isNull();
        }

        @Test
        @DisplayName("목록은 지역 지표를 한 번만 조회해 모든 항목에 붙인다")
        void 목록_지표부착() {
            // given
            ContentListRequest request = new ContentListRequest("HADONG", null, null, null, null, 0, 20);
            ContentListResponse listResponse = new ContentListResponse(2, 0, 20, List.of(
                    new ContentSummaryResponse("c1", "쌍계사", 12, "하동군", null, 35.2, 127.5,
                            ContentCategory.CULTURE, null, true, "HADONG", null),
                    new ContentSummaryResponse("c2", "화개장터", 12, "하동군", null, 35.3, 127.6,
                            ContentCategory.ATTRACTION, null, false, "HADONG", null)));
            given(adapter.fetchList(request, Region.HADONG)).willReturn(listResponse);
            given(visitorStatsService.findByContentIds(Region.HADONG, List.of("c1", "c2")))
                    .willReturn(Map.of("c1", STATS, "c2", STATS));

            // when
            ContentListResponse result = contentService.getContents(request);

            // then
            assertThat(result.items()).allSatisfy(item -> assertThat(item.visitorStats()).isEqualTo(STATS));
            verify(visitorStatsService).findByContentIds(Region.HADONG, List.of("c1", "c2"));
        }
    }

    @Nested
    @DisplayName("대표 사진")
    class RepresentativeImage {

        private final ContentListRequest request = new ContentListRequest("HADONG", null, null, null, null, 0, 20);

        private ContentSummaryResponse item(String contentId, String firstImage) {
            return new ContentSummaryResponse(contentId, "장소", 12, "하동", firstImage, 35.0, 127.5,
                    ContentCategory.ATTRACTION, null, false, "HADONG", null);
        }

        @Test
        @DisplayName("목록에서 사진이 빈 항목만 한 번에 모아 채운다")
        void fillsBlankListImages() {
            // given
            given(adapter.fetchList(request, Region.HADONG)).willReturn(new ContentListResponse(3, 0, 20,
                    List.of(item("1", ""), item("2", "http://tong.visitkorea.or.kr/2.jpg"), item("3", null))));
            given(representativeImages.findByContentIds(List.of("1", "3")))
                    .willReturn(Map.of("1", "http://tong.visitkorea.or.kr/1.jpg"));

            // when
            ContentListResponse result = contentService.getContents(request);

            // then
            assertThat(result.items()).extracting(ContentSummaryResponse::firstImage).containsExactly(
                    "https://tong.visitkorea.or.kr/1.jpg", "https://tong.visitkorea.or.kr/2.jpg", null);
        }

        @Test
        @DisplayName("대표 사진 조회가 실패해도 목록은 그대로 내려 준다")
        void lookupFailureKeepsList() {
            // given
            given(adapter.fetchList(request, Region.HADONG))
                    .willReturn(new ContentListResponse(1, 0, 20, List.of(item("1", ""))));
            given(representativeImages.findByContentIds(List.of("1")))
                    .willThrow(new IllegalStateException("db"));

            // when
            ContentListResponse result = contentService.getContents(request);

            // then
            assertThat(result.items()).extracting(ContentSummaryResponse::firstImage).containsExactly("");
        }

        @Test
        @DisplayName("실시간 상세에 사진이 없으면 저장된 대표 사진을 내려 준다")
        void fillsEmptyDetailImages() {
            // given
            ContentDetailResponse detail = new ContentDetailResponse("1", "장소", 12, "하동", null, null, 35.0,
                    127.5, null, null, null, null, null, null, null, null, null, "TourAPI", List.of(),
                    ContentCategory.ATTRACTION, false, "HADONG", null);
            given(adapter.fetchDetail("1")).willReturn(detail);
            given(representativeImages.findByContentIds(List.of("1")))
                    .willReturn(Map.of("1", "http://tong.visitkorea.or.kr/1.jpg"));

            // when
            ContentDetailResponse result = contentService.getContentDetail("1");

            // then
            assertThat(result.images()).containsExactly(
                    new ContentDetailResponse.ImageItem("https://tong.visitkorea.or.kr/1.jpg", null));
        }
    }
}
