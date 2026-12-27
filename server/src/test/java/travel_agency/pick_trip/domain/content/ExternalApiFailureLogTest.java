package travel_agency.pick_trip.domain.content;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowableOfType;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.BDDMockito.given;
import static org.mockito.BDDMockito.willThrow;
import static org.mockito.Mockito.mock;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

import feign.FeignException;
import feign.RetryableException;
import feign.Retryer;
import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.UncheckedIOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.YearMonth;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.function.Supplier;
import org.assertj.core.api.ThrowableAssert.ThrowingCallable;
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
import org.springframework.mock.web.MockHttpServletRequest;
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
import travel_agency.pick_trip.domain.content.client.TourApiLiveClient;
import travel_agency.pick_trip.domain.content.client.TourPhotoClient;
import travel_agency.pick_trip.domain.content.client.VisitorStatsClient;
import travel_agency.pick_trip.domain.content.entity.ContentCategory;
import travel_agency.pick_trip.domain.content.entity.TravelContent;
import travel_agency.pick_trip.domain.content.repository.TravelContentRepository;
import travel_agency.pick_trip.domain.content.service.CodeSeedService;
import travel_agency.pick_trip.domain.content.service.CongestionService;
import travel_agency.pick_trip.domain.content.service.ContentCollectService;
import travel_agency.pick_trip.domain.content.service.ContentSyncService;
import travel_agency.pick_trip.domain.content.service.DetailCallBudget;
import travel_agency.pick_trip.domain.content.service.FestivalCollectService;
import travel_agency.pick_trip.domain.content.service.ImageEnrichService;
import travel_agency.pick_trip.domain.content.service.PhotoSyncService;
import travel_agency.pick_trip.domain.content.service.RoadMatrixResolver;
import travel_agency.pick_trip.domain.content.service.VisitorStatsService;
import travel_agency.pick_trip.domain.itinerary.client.PublicHolidayClient;
import travel_agency.pick_trip.domain.itinerary.scheduling.SchedulingPlace;
import travel_agency.pick_trip.domain.itinerary.service.ElevationResolver;
import travel_agency.pick_trip.domain.itinerary.service.PublicHolidayService;
import travel_agency.pick_trip.domain.region.Region;
import travel_agency.pick_trip.gloal.error.GlobalExceptionHandler;
import travel_agency.pick_trip.gloal.scheduler.ContentSyncScheduler;
import travel_agency.pick_trip.gloal.scheduler.PublicHolidayScheduler;
import travel_agency.pick_trip.gloal.scheduler.VisitorStatsScheduler;

/** 외부 API가 여러 방식으로 실패할 때, 실제 HTTP 응답부터 화면 조회·수집·스케줄러·전역 예외 처리의 로그까지 확인한다. */
@SpringBootTest(properties = {
        "tour-api.service-key=" + ExternalApiFailureLogTest.KEY,
        "spring.cloud.openfeign.client.config.default.connect-timeout=300",
        "spring.cloud.openfeign.client.config.default.read-timeout=300",
        "spring.cloud.openfeign.client.config.default.retryer="
                + "travel_agency.pick_trip.domain.content.ExternalApiFailureLogTest$NoRetry"
})
@AutoConfigureMockMvc
@Testcontainers
@ExtendWith(OutputCaptureExtension.class)
@DisplayName("외부 API 실패 로그")
class ExternalApiFailureLogTest {

    /** 공공데이터포털 키처럼 이미 인코딩된 글자와 +, /, = 를 섞은 가짜 값. */
    static final String KEY = "FAKEKEY123%2Bab+cd/ef%3D==";

    /** 답장의 {@code @URL}은 받은 요청 주소로 바꿔, 서버가 주소를 그대로 돌려주는 경우까지 본다. null 은 답하지 않는다. */
    enum Failure {
        REFUSED(null, "ConnectException status=-1"),
        TIMEOUT(null, "SocketTimeoutException status=-1"),
        CLOSED("", "SocketException status=-1"),
        NOT_HTTP("garbage\r\n\r\n", "IOException status=-1"),
        SERVER_ERROR(http("500 Error", "failed @URL"), "status=500"),
        TOO_MANY_REQUESTS(http("429 Too Many Requests", "limited @URL"), "TooManyRequests status=429"),
        REDIRECT(http("302 Found\r\nLocation: https://127.0.0.1@URL", "moved to @URL"), "FeignException status=302"),
        KEY_ERROR_XML(http("200 OK", "<OpenAPI_ServiceResponse>@URL</OpenAPI_ServiceResponse>"),
                "JsonParseException status=200"),
        QUOTA_IN_HEADER(http("200 OK", """
                {"response":{"header":{"resultCode":"22","resultMsg":"LIMITED @URL"},"body":""}}"""), "code=22");

        final String reply;
        final String logged;

        Failure(String reply, String logged) {
            this.reply = reply;
            this.logged = logged;
        }

        private static String http(String status, String body) {
            return "HTTP/1.1 " + status + "\r\nContent-Type: application/json\r\nConnection: close\r\n\r\n" + body;
        }
    }

    public static class NoRetry implements Retryer {
        @Override
        public void continueOrPropagate(RetryableException e) {
            throw e;
        }

        @Override
        public Retryer clone() {
            return this;
        }
    }

    @Container
    @ServiceConnection
    static final MySQLContainer MYSQL = new MySQLContainer("mysql:8.4");

    private static final FakeApi API = new FakeApi();

    @Autowired private MockMvc mockMvc;
    @Autowired private TravelContentRepository contents;
    @Autowired private TourApiContentAdapter adapter;
    @Autowired private TourApiClient tourApiClient;
    @Autowired private TourApiLiveClient liveClient;
    @Autowired private TourPhotoClient photoClient;
    @Autowired private VisitorStatsClient visitorStatsClient;
    @Autowired private PublicHolidayClient holidayClient;
    @Autowired private ContentCollectService collectService;
    @Autowired private ContentSyncService syncService;
    @Autowired private FestivalCollectService festivalService;
    @Autowired private ImageEnrichService enrichService;
    @Autowired private PhotoSyncService photoSyncService;
    @Autowired private VisitorStatsService visitorStatsService;
    @Autowired private PublicHolidayService holidayService;
    @Autowired private CodeSeedService codeSeedService;
    @Autowired private RoadMatrixResolver roadMatrixResolver;
    @Autowired private ElevationResolver elevationResolver;

    @DynamicPropertySource
    static void baseUrls(DynamicPropertyRegistry registry) {
        for (String name : List.of("tour-api.base-url", "tour-api.photo-base-url",
                "visitor-stats.base-url", "public-holiday.base-url", "kakao-mobility.base-url", "elevation.base-url")) {
            registry.add(name, API::baseUrl);
        }
    }

    @AfterAll
    static void stopApi() {
        API.refuse();
    }

    @BeforeEach
    void reset() {
        contents.deleteAll();
        contents.save(TravelContent.builder().sourceContentId("1").title("쌍계사").contentTypeId("12")
                .region(Region.HADONG).category(ContentCategory.CULTURE).address("주소")
                .latitude(35.0).longitude(127.0).build());
        resume();
    }

    @ParameterizedTest
    @EnumSource(Failure.class)
    @DisplayName("화면 조회가 실패하면 예외 종류와 상태만 남긴다.")
    void logsLiveFailure(Failure failure, CapturedOutput output) throws Exception {
        // given
        API.failWith(failure);

        // when
        for (String url : List.of("/api/v1/contents?region=HADONG", "/api/v1/contents?region=HADONG&keyword=a",
                "/api/v1/contents/1", "/api/v1/contents/2", "/api/v1/contents/2/nearby")) {
            resume();
            String body = mockMvc.perform(get(url)).andReturn().getResponse().getContentAsString();
            assertClean(body);
        }

        // then
        assertThat(output).contains(failure.logged);
        assertClean(output.toString());
    }

    @ParameterizedTest
    @EnumSource(Failure.class)
    @DisplayName("수집이 실패하면 대상과 예외 종류, 상태만 남기고 끝까지 진행한다.")
    void logsCollectFailure(Failure failure, CapturedOutput output) {
        // given
        API.failWith(failure);

        // when
        collectService.collectRegion(Region.HADONG, new DetailCallBudget(10));
        syncService.syncRegion(Region.HADONG);
        festivalService.collectFestivals(Region.HADONG, "20270101");
        enrichService.enrichRegion(Region.HADONG);
        photoSyncService.syncPhotos("20270101");
        visitorStatsService.collectMonth(YearMonth.of(2026, 11));
        holidayService.collectYear(2027);

        // then
        for (String target : List.of("region=HADONG type=12 page=1", "[동기화] HADONG", "축제", "콘텐츠 1",
                "from=20270101", "2026-11 1페이지", "2027년")) {
            assertLogged(output, target, failure.logged);
        }
        assertClean(output.toString());
    }

    @ParameterizedTest
    @EnumSource(value = Failure.class, mode = EnumSource.Mode.EXCLUDE, names = "QUOTA_IN_HEADER")
    @DisplayName("코드 수집·길찾기·고도 조회가 실패해도 같은 형식으로 남긴다.")
    void logsOtherFailures(Failure failure, CapturedOutput output) {
        // given
        API.failWith(failure);
        List<SchedulingPlace> places = List.of(place("1", 35.0), place("2", 35.01));

        // when
        codeSeedService.seedAll();
        roadMatrixResolver.resolve(places);
        elevationResolver.resolve(places);

        // then
        for (String target : List.of("/areaCode2", "/ldongCode2", "/categoryCode2", "/lclsSystmCode2")) {
            assertLogged(output, target, failure.logged);
        }
        // 이 둘은 5xx 를 재시도 예외로 바꾸지 않고, 길찾기는 본문을 다른 해석기로 읽어 상태만 같다.
        String status = failure.logged.substring(failure.logged.indexOf("status="));
        assertLogged(output, "Kakao Mobility", status);
        assertLogged(output, "[고도]", status);
        assertClean(output.toString());
        assertThat(output).doesNotContain("ci-dummy-kakao-rest-api-key").doesNotContain("locations=");
    }

    @ParameterizedTest
    @EnumSource(value = Failure.class, mode = EnumSource.Mode.EXCLUDE, names = "QUOTA_IN_HEADER")
    @DisplayName("스케줄러와 전역 예외 처리가 예외를 스택 추적까지 남겨도 요청 주소의 인증 정보는 들어가지 않는다.")
    void logsStackTrace(Failure failure, CapturedOutput output) {
        // given
        API.failWith(failure);
        List<ThrowingCallable> calls = List.of(
                () -> tourApiClient.getAreaBasedList("48", "850", null, 1, 20),
                () -> liveClient.getDetailCommon("1"),
                () -> photoClient.searchGallery("쌍계사", 1, 20),
                () -> visitorStatsClient.getLocalRegionVisitors("20261101", "20261130", 1, 20),
                () -> holidayClient.getHolidays(2027, 100));

        for (ThrowingCallable call : calls) {
            FeignException e = catchThrowableOfType(FeignException.class, call);

            // when
            new GlobalExceptionHandler().handleException(e, new MockHttpServletRequest());
            runSchedulers(e);
        }

        // then
        assertThat(output).contains("INTERNAL_SERVER_ERROR").contains("콘텐츠 동기화 단계 실패")
                .contains("방문자수 수집").contains("공휴일 수집").contains("\tat ");
        assertClean(output.toString());
    }

    @Test
    @DisplayName("인증키는 설정한 값 그대로 요청마다 한 번 실려 간다.")
    void sendsServiceKeyOnce() {
        // given
        API.failWith(Failure.QUOTA_IN_HEADER);
        List<Supplier<Object>> calls = List.of(
                () -> tourApiClient.getAreaBasedList("48", "850", null, 1, 20),
                () -> liveClient.getDetailCommon("1"),
                () -> photoClient.searchGallery("쌍계사", 1, 20),
                () -> visitorStatsClient.getLocalRegionVisitors("20261101", "20261130", 1, 20),
                () -> holidayClient.getHolidays(2027, 100));

        // when
        calls.forEach(Supplier::get);

        // then
        assertThat(API.requests).hasSize(5).allSatisfy(url -> assertThat(url.split("[?&]"))
                .containsOnlyOnce("serviceKey=" + KEY)
                .containsOnlyOnce("_type=json", "MobileOS=ETC", "MobileApp=PickTrip"));
    }

    private static void runSchedulers(FeignException e) {
        ContentSyncService sync = mock(ContentSyncService.class);
        willThrow(e).given(sync).syncRegion(any());
        PhotoSyncService photo = mock(PhotoSyncService.class);
        given(photo.syncRecentPhotos()).willThrow(e);
        new ContentSyncScheduler(sync, mock(ImageEnrichService.class), photo,
                mock(ContentCollectService.class), mock(FestivalCollectService.class)).syncAllRegions();

        VisitorStatsService visitors = mock(VisitorStatsService.class);
        willThrow(e).given(visitors).collectMonth(any());
        new VisitorStatsScheduler(visitors, mock(CongestionService.class)).collectRegionVisitorStats();

        PublicHolidayService holidays = mock(PublicHolidayService.class);
        willThrow(e).given(holidays).collectYear(anyInt());
        new PublicHolidayScheduler(holidays).collectPublicHolidays();
    }

    private static SchedulingPlace place(String contentId, double latitude) {
        return new SchedulingPlace(contentId, "장소", null, latitude, 127.5, null, 90, false);
    }

    /** 앞 요청의 실패 때문에 쉬고 있으면 관광공사 API를 부르지 않는다. */
    private void resume() {
        TourApiContentAdapter target = AopTestUtils.getTargetObject(adapter);
        ReflectionTestUtils.setField(target, "pausedUntil", Instant.MIN);
    }

    private static void assertLogged(CapturedOutput output, String target, String reason) {
        assertThat(output.toString().lines()).anyMatch(line -> line.contains(target) && line.contains(reason));
    }

    private static void assertClean(String text) {
        assertThat(text).doesNotContain("FAKEKEY123").doesNotContain("serviceKey=");
    }

    /** 연결 거부나 HTTP가 아닌 답까지 흉내 내려고 소켓으로 만든 서버. */
    private static final class FakeApi {

        final List<String> requests = new CopyOnWriteArrayList<>();
        private final List<Socket> unanswered = new CopyOnWriteArrayList<>();
        private volatile Failure failure = Failure.REFUSED;
        private int port;
        private ServerSocket server;
        private Thread serving;

        FakeApi() {
            listen();
        }

        String baseUrl() {
            return "http://127.0.0.1:" + port;
        }

        void failWith(Failure next) {
            refuse();
            requests.clear();
            failure = next;
            if (next != Failure.REFUSED) {
                listen();
            }
        }

        void refuse() {
            try {
                server.close();
                for (Socket socket : unanswered) {
                    socket.close();
                }
                unanswered.clear();
                // accept 를 기다리던 스레드가 끝나야 포트가 풀린다.
                serving.join();
            } catch (IOException e) {
                throw new UncheckedIOException(e);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
        }

        private void listen() {
            try {
                ServerSocket opened = new ServerSocket();
                opened.setReuseAddress(true);
                opened.bind(new InetSocketAddress(InetAddress.getLoopbackAddress(), port));
                port = opened.getLocalPort();
                server = opened;
                serving = Thread.ofVirtual().start(() -> serve(opened));
            } catch (IOException e) {
                throw new UncheckedIOException(e);
            }
        }

        private void serve(ServerSocket opened) {
            while (!opened.isClosed()) {
                try {
                    answer(opened.accept());
                } catch (IOException e) {
                    // 서버를 닫았거나 상대가 먼저 끊었다.
                }
            }
        }

        private void answer(Socket socket) throws IOException {
            BufferedReader in = new BufferedReader(
                    new InputStreamReader(socket.getInputStream(), StandardCharsets.UTF_8));
            String requestLine = in.readLine();
            for (String line = requestLine; line != null && !line.isEmpty(); ) {
                line = in.readLine();
            }
            String url = requestLine == null ? "" : requestLine.split(" ")[1];
            requests.add(url);
            if (failure.reply == null) {
                unanswered.add(socket);
                return;
            }
            try (socket) {
                socket.getOutputStream().write(failure.reply.replace("@URL", url).getBytes(StandardCharsets.UTF_8));
            }
        }
    }
}
