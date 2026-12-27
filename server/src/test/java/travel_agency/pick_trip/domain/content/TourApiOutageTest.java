package travel_agency.pick_trip.domain.content;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.is;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import feign.FeignException;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.cache.CacheManager;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.util.AopTestUtils;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.mysql.MySQLContainer;
import travel_agency.pick_trip.domain.content.adapter.TourApiContentAdapter;
import travel_agency.pick_trip.domain.content.client.TourApiClient;
import travel_agency.pick_trip.domain.content.entity.ContentCategory;
import travel_agency.pick_trip.domain.content.entity.ContentDetail;
import travel_agency.pick_trip.domain.content.entity.ContentImage;
import travel_agency.pick_trip.domain.content.entity.DataStatus;
import travel_agency.pick_trip.domain.content.entity.ImageSource;
import travel_agency.pick_trip.domain.content.entity.TravelContent;
import travel_agency.pick_trip.domain.content.repository.TravelContentRepository;
import travel_agency.pick_trip.domain.region.Region;

/** 관광공사 API가 여러 방식으로 실패할 때, 실제 HTTP 응답부터 DB로 만든 화면 응답까지 이어서 확인한다. */
@SpringBootTest
@AutoConfigureMockMvc
@Testcontainers
@ExtendWith(OutputCaptureExtension.class)
@DisplayName("관광공사 API 장애")
class TourApiOutageTest {

    /** 관광공사가 실패를 알리는 방식. 한도 초과와 키 오류는 200 본문으로도 온다. */
    enum Failure {
        SERVER_ERROR(500, "error"),
        TOO_MANY_REQUESTS(429, "API rate limit exceeded"),
        QUOTA_IN_HEADER(200, """
                {"response":{"header":{"resultCode":"22","resultMsg":"LIMITED"},"body":""}}"""),
        ERROR_WITHOUT_RESPONSE(200, """
                {"responseTime":"2026-12-27","resultCode":"10","resultMsg":"INVALID_REQUEST_PARAMETER_ERROR"}"""),
        KEY_ERROR_XML(200, """
                <OpenAPI_ServiceResponse><cmmMsgHeader><returnReasonCode>30</returnReasonCode></cmmMsgHeader>\
                </OpenAPI_ServiceResponse>"""),
        EMPTY_BODY(200, "");

        final int status;
        final String body;

        Failure(int status, String body) {
            this.status = status;
            this.body = body;
        }
    }

    @Container
    @ServiceConnection
    static final MySQLContainer MYSQL = new MySQLContainer("mysql:8.4");

    /** 경로별 응답. 없는 경로는 답하지 않고 붙잡아 둔다. */
    private static final Map<String, Failure> FAILURES = new ConcurrentHashMap<>();
    private static final Map<String, String> BODIES = new ConcurrentHashMap<>();
    private static final List<String> CALLS = new CopyOnWriteArrayList<>();
    private static final CountDownLatch RELEASE = new CountDownLatch(1);
    private static final HttpServer TOUR_API = startTourApi();

    @Autowired private MockMvc mockMvc;
    @Autowired private TravelContentRepository contents;
    @Autowired private CacheManager cacheManager;
    @Autowired private TourApiClient collectingClient;
    @Autowired private TourApiContentAdapter adapter;

    @DynamicPropertySource
    static void tourApi(DynamicPropertyRegistry registry) {
        registry.add("tour-api.base-url", () -> "http://127.0.0.1:" + TOUR_API.getAddress().getPort());
    }

    @AfterAll
    static void stopTourApi() {
        RELEASE.countDown();
        TOUR_API.stop(0);
    }

    @BeforeEach
    void reset() {
        FAILURES.clear();
        BODIES.clear();
        CALLS.clear();
        cacheManager.getCache("contentDetail").clear();
        contents.deleteAll();
        // 앞 테스트의 실패 때문에 쉬고 있으면 관광공사 API를 부르지 않는다.
        TourApiContentAdapter target = AopTestUtils.getTargetObject(adapter);
        ReflectionTestUtils.setField(target, "pausedUntil", Instant.MIN);
    }

    @ParameterizedTest
    @EnumSource(Failure.class)
    @DisplayName("어떤 방식으로 실패해도 저장된 장소로 목록과 상세를 만든다.")
    void servesStoredContents(Failure failure) throws Exception {
        // given
        failAll(failure);
        save("1", "쌍계사", "12", Region.HADONG);

        // when & then
        mockMvc.perform(get("/api/v1/contents").param("region", "HADONG"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalCount").value(1))
                .andExpect(jsonPath("$.page").value(0))
                .andExpect(jsonPath("$.size").value(20))
                .andExpect(jsonPath("$.items[0].contentId").value("1"))
                .andExpect(jsonPath("$.items[0].contentTypeId").value(12))
                .andExpect(jsonPath("$.items[0].region").value("HADONG"));
        mockMvc.perform(get("/api/v1/contents/1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.title").value("쌍계사"));
    }

    @ParameterizedTest
    @EnumSource(Failure.class)
    @DisplayName("저장된 장소도 없으면 지금처럼 오류를 낸다.")
    void failsWhenNothingStored(Failure failure) throws Exception {
        // given
        failAll(failure);

        // when & then
        mockMvc.perform(get("/api/v1/contents").param("region", "HADONG"))
                .andExpect(status().isBadGateway())
                .andExpect(jsonPath("$.code").value("CONTENT_PROVIDER_FAILED"));
        mockMvc.perform(get("/api/v1/contents/1"))
                .andExpect(status().isBadGateway())
                .andExpect(jsonPath("$.code").value("CONTENT_PROVIDER_FAILED"));
    }

    @Test
    @DisplayName("저장된 목록은 지역·분류·검색어로 거르고 제목순으로 쪽을 나누며 전체 개수를 센다.")
    void filtersAndPagesStoredList() throws Exception {
        // given
        failAll(Failure.TOO_MANY_REQUESTS);
        save("5", "다 서원", "12", Region.HADONG);
        save("4", "가 서원", "12", Region.HADONG);
        save("3", "나 서원", "14", Region.HADONG);
        save("2", "라 식당 100%", "39", Region.HADONG);
        save("1", "가 서원", "12", Region.YEONGJU);
        contents.save(content("6", "마 서원", "12", Region.HADONG, DataStatus.INACTIVE));

        // when & then
        expectList("", 4, "4", "3", "5", "2");
        expectList("&size=2&page=0", 4, "4", "3");
        expectList("&size=2&page=1", 4, "5", "2");
        expectList("&size=2&page=2", 4);
        expectList("&contentTypeId=12", 2, "4", "5");
        expectList("&contentTypeId=", 4, "4", "3", "5", "2");
        expectList("&keyword=서원", 3, "4", "3", "5");
        expectList("&keyword= 서원 &contentTypeId=12&size=1&page=1", 2, "5");
        expectList("&keyword=%25", 1, "2");
        expectList("&indoorOnly=true", 1, "3");
        expectList("&indoorOnly=false", 2, "4", "5");
        expectList("&companion=FAMILY", 1, "3");
        expectList("&keyword=nowhere", 0);
        expectList("&contentTypeId=32", 0);
        mockMvc.perform(get("/api/v1/contents/6")).andExpect(status().isBadGateway());
    }

    @Test
    @DisplayName("그 지역에 보여 줄 수 있는 장소가 하나도 없으면 빈 목록이 아니라 원래 오류를 낸다.")
    void failsWhenRegionHasNoVisibleContents() throws Exception {
        // given
        failAll(Failure.TOO_MANY_REQUESTS);
        save("1", "쌍계사", "12", Region.HADONG);
        contents.save(content("2", "부석사", "12", Region.YEONGJU, DataStatus.INACTIVE));

        // when & then
        mockMvc.perform(get("/api/v1/contents").param("region", "YEONGJU")).andExpect(status().isBadGateway());
    }

    @Test
    @DisplayName("매장 표시는 실시간 목록과 저장된 목록에 똑같이 붙는다.")
    void marksEverydayStoresInBothLists() throws Exception {
        // given
        String store = EverydayStores.ids().iterator().next();
        save(store, "가 매장", "38", Region.HADONG);
        save("1", "나 시장", "38", Region.HADONG);
        BODIES.put("/areaBasedList2", ok("""
                {"contentid":"%s","contenttypeid":"38","title":"가 매장"},
                {"contentid":"1","contenttypeid":"38","title":"나 시장"}""".formatted(store)));

        // when & then
        for (boolean outage : List.of(false, true)) {
            if (outage) {
                failAll(Failure.QUOTA_IN_HEADER);
            }
            mockMvc.perform(get("/api/v1/contents").param("region", "HADONG"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.items[*].contentId").value(contains(store, "1")))
                    .andExpect(jsonPath("$.items[*].everydayStore").value(contains(true, false)));
        }
    }

    @Test
    @DisplayName("저장되지 않은 장소는 소개·사진 정보가 오류로 와도 받은 만큼 보여 주고 캐시에는 남기지 않는다.")
    void showsPartialDetailWithoutCaching() throws Exception {
        // given
        BODIES.put("/detailCommon2", ok("""
                {"contentid":"9","contenttypeid":"32","title":"한옥 숙소","lDongRegnCd":"48","lDongSignguCd":"850"}"""));
        FAILURES.put("/detailIntro2", Failure.QUOTA_IN_HEADER);
        for (Failure failure : List.of(Failure.QUOTA_IN_HEADER, Failure.ERROR_WITHOUT_RESPONSE, Failure.EMPTY_BODY)) {
            FAILURES.put("/detailImage2", failure);

            // when & then
            mockMvc.perform(get("/api/v1/contents/9"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.title").value("한옥 숙소"))
                    .andExpect(jsonPath("$.useTime").isEmpty())
                    .andExpect(jsonPath("$.images").value(hasSize(0)));
            assertThat(cacheManager.getCache("contentDetail").get("9")).isNull();
        }
    }

    @Test
    @DisplayName("주변 장소도 오류 본문을 빈 결과로 보지 않고, 쉬는 동안에는 관광공사 API를 부르지 않는다.")
    void nearbyFailsFastWhilePaused() throws Exception {
        // given
        save("1", "쌍계사", "12", Region.HADONG);
        FAILURES.put("/locationBasedList2", Failure.ERROR_WITHOUT_RESPONSE);
        mockMvc.perform(get("/api/v1/contents/1/nearby"))
                .andExpect(status().isBadGateway())
                .andExpect(jsonPath("$.code").value("CONTENT_PROVIDER_FAILED"));
        failAll(Failure.SERVER_ERROR);
        mockMvc.perform(get("/api/v1/contents/1")).andExpect(status().isOk());
        CALLS.clear();

        // when & then
        mockMvc.perform(get("/api/v1/contents/1/nearby")).andExpect(status().isBadGateway());
        assertThat(CALLS).isEmpty();
    }

    @Test
    @DisplayName("저장된 상세는 운영 정보·사진·축제 기간을 담고, 없는 값은 평소와 같은 빈 값으로 둔다.")
    void mapsStoredDetail() throws Exception {
        // given
        failAll(Failure.QUOTA_IN_HEADER);
        TravelContent full = TravelContent.builder().sourceContentId("1").contentTypeId("15").title("야생차 축제")
                .region(Region.HADONG).category(ContentCategory.FESTIVAL).summary("차 축제").address("하동군 화개면")
                .latitude(35.1).longitude(127.6).tel("055").homepage("https://example.com").firstImage("https://a/1.jpg")
                .build();
        ContentDetail detail = ContentDetail.builder().useTime("10:00~18:00").restDate("없음").parking("가능")
                .chkBabyCarriage("가능").chkPet("불가").useFee("무료").build();
        detail.updateEventPeriod("20270501", "20270505");
        full.assignDetail(detail);
        full.addImage(ContentImage.builder().source(ImageSource.PHOTO_GALLERY).imageUrl("https://a/g.jpg").build());
        full.addImage(ContentImage.builder().source(ImageSource.TOUR_API).imageUrl("https://a/t.jpg").title("전경").build());
        contents.save(full);
        contents.save(TravelContent.builder().sourceContentId("2").title("이름만").region(Region.YEONGJU).build());

        // when & then
        mockMvc.perform(get("/api/v1/contents/1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.contentTypeId").value(15))
                .andExpect(jsonPath("$.address").value("하동군 화개면"))
                .andExpect(jsonPath("$.tel").value("055"))
                .andExpect(jsonPath("$.homepage").value("https://example.com"))
                .andExpect(jsonPath("$.latitude").value(35.1))
                .andExpect(jsonPath("$.longitude").value(127.6))
                .andExpect(jsonPath("$.summary").value("차 축제"))
                .andExpect(jsonPath("$.useTime").value("10:00~18:00"))
                .andExpect(jsonPath("$.restDate").value("없음"))
                .andExpect(jsonPath("$.parking").value("가능"))
                .andExpect(jsonPath("$.useFee").value("무료"))
                .andExpect(jsonPath("$.chkBabyCarriage").value("가능"))
                .andExpect(jsonPath("$.chkPet").value("불가"))
                .andExpect(jsonPath("$.stayDuration").value("약 2~3시간"))
                .andExpect(jsonPath("$.dataSource").value("TourAPI"))
                .andExpect(jsonPath("$.images[*].imageUrl").value(contains("https://a/t.jpg")))
                .andExpect(jsonPath("$.images[0].title").value("전경"))
                .andExpect(jsonPath("$.category").value("FESTIVAL"))
                .andExpect(jsonPath("$.region").value("HADONG"))
                .andExpect(jsonPath("$.eventStartDate").value("2027-05-01"))
                .andExpect(jsonPath("$.eventEndDate").value("2027-05-05"));
        // 앱은 주소가 늘 문자열이라고 보고 toLowerCase 를 부른다.
        mockMvc.perform(get("/api/v1/contents/2"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.contentTypeId").value(0))
                .andExpect(jsonPath("$.address").value(""))
                .andExpect(jsonPath("$.latitude").value(0.0))
                .andExpect(jsonPath("$.useTime").isEmpty())
                .andExpect(jsonPath("$.images").value(hasSize(0)))
                .andExpect(jsonPath("$.category").value("ATTRACTION"));
        mockMvc.perform(get("/api/v1/contents").param("region", "YEONGJU"))
                .andExpect(jsonPath("$.items[0].address").value(""))
                .andExpect(jsonPath("$.items[0].category").value("ATTRACTION"));
    }

    @Test
    @DisplayName("대신 보여 준 상세는 캐시에 남지 않아, 관광공사 API가 돌아오면 바로 실시간 상세를 보여 준다.")
    void storedDetailIsNotCached() throws Exception {
        // given - 공통 정보는 오고 소개 정보에서 한도에 걸린다
        save("1", "저장된 이름", "12", Region.HADONG);
        BODIES.put("/detailCommon2", ok("""
                {"contentid":"1","contenttypeid":"12","title":"실시간 이름","lDongRegnCd":"48","lDongSignguCd":"850"}"""));
        FAILURES.put("/detailIntro2", Failure.QUOTA_IN_HEADER);
        BODIES.put("/detailImage2", ok(""));
        mockMvc.perform(get("/api/v1/contents/1")).andExpect(jsonPath("$.title").value("저장된 이름"));
        assertThat(cacheManager.getCache("contentDetail").get("1")).isNull();

        // when
        FAILURES.clear();
        BODIES.put("/detailIntro2", ok("""
                {"contentid":"1","contenttypeid":"12","usetime":"상시"}"""));

        // then
        mockMvc.perform(get("/api/v1/contents/1"))
                .andExpect(jsonPath("$.title").value("실시간 이름"))
                .andExpect(jsonPath("$.useTime").value("상시"));
        assertThat(cacheManager.getCache("contentDetail").get("1")).isNotNull();
    }

    @Test
    @DisplayName("답이 없으면 앱이 포기하기 전에 저장된 장소를 주고, 그 뒤 요청은 기다리지 않는다.")
    void answersBeforeAppGivesUp(CapturedOutput output) throws Exception {
        // given - 아무 경로도 답하지 않는다
        save("1", "쌍계사", "12", Region.HADONG);

        // when
        long start = System.nanoTime();
        mockMvc.perform(get("/api/v1/contents").param("region", "HADONG").param("keyword", "쌍계"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[0].contentId").value("1"));
        Duration first = Duration.ofNanos(System.nanoTime() - start);
        mockMvc.perform(get("/api/v1/contents/1")).andExpect(status().isOk());
        mockMvc.perform(get("/api/v1/contents").param("region", "HADONG")).andExpect(status().isOk());

        // then
        assertThat(first).isLessThan(Duration.ofSeconds(8));
        assertThat(CALLS).containsExactly("/searchKeyword2");
        assertThat(output).contains("저장된 장소로 대신").contains("SocketTimeoutException")
                .doesNotContain("쌍계").doesNotContain("ci-dummy-tour-api-key").doesNotContain("serviceKey");
    }

    @Test
    @DisplayName("화면 조회는 다시 시도하지 않고, 밤에 도는 수집은 전처럼 세 번까지 시도한다.")
    void retriesOnlyWhileCollecting() throws Exception {
        // given
        failAll(Failure.SERVER_ERROR);

        // when & then
        mockMvc.perform(get("/api/v1/contents").param("region", "HADONG")).andExpect(status().isBadGateway());
        assertThat(CALLS).hasSize(1);

        CALLS.clear();
        assertThatThrownBy(() -> collectingClient.getAreaBasedList("48", "850", null, 1, 20))
                .isInstanceOf(FeignException.class);
        assertThat(CALLS).hasSize(3);
    }

    private void expectList(String query, int totalCount, String... ids) throws Exception {
        String url = "/api/v1/contents?region=HADONG" + query;
        mockMvc.perform(get(URI.create(url.replace(" ", "%20").replace("서원", "%EC%84%9C%EC%9B%90"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalCount").value(totalCount))
                .andExpect(jsonPath("$.items[*].contentId").value(is(List.of(ids))));
    }

    private void save(String id, String title, String contentTypeId, Region region) {
        contents.save(content(id, title, contentTypeId, region, DataStatus.ACTIVE));
    }

    private static TravelContent content(String id, String title, String typeId, Region region, DataStatus status) {
        return TravelContent.builder().sourceContentId(id).title(title).contentTypeId(typeId).region(region)
                .category(ContentCategory.CULTURE).address("주소").latitude(35.0).longitude(127.0).dataStatus(status).build();
    }

    private static void failAll(Failure failure) {
        for (String path : List.of("/areaBasedList2", "/searchKeyword2", "/detailCommon2")) {
            FAILURES.put(path, failure);
        }
    }

    private static String ok(String item) {
        String items = item.isEmpty() ? "\"\"" : "{\"item\":[" + item + "]}";
        return "{\"response\":{\"header\":{\"resultCode\":\"0000\"},\"body\":{\"items\":" + items + "}}}";
    }

    private static HttpServer startTourApi() {
        try {
            HttpServer server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
            server.setExecutor(Executors.newCachedThreadPool());
            server.createContext("/", TourApiOutageTest::answer);
            server.start();
            return server;
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    private static void answer(HttpExchange exchange) throws IOException {
        String path = exchange.getRequestURI().getPath();
        CALLS.add(path);
        Failure failure = FAILURES.get(path);
        String body = failure != null ? failure.body : BODIES.get(path);
        if (body == null) {
            try {
                RELEASE.await();
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
            exchange.close();
            return;
        }
        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        exchange.sendResponseHeaders(failure != null ? failure.status : 200, bytes.length == 0 ? -1 : bytes.length);
        exchange.getResponseBody().write(bytes);
        exchange.close();
    }
}
