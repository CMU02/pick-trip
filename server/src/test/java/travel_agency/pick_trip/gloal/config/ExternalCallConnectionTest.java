package travel_agency.pick_trip.gloal.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyDouble;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.BDDMockito.given;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.sun.net.httpserver.HttpServer;
import com.zaxxer.hikari.HikariDataSource;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.YearMonth;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.security.oauth2.client.registration.ClientRegistration;
import org.springframework.security.oauth2.client.userinfo.OAuth2UserRequest;
import org.springframework.security.oauth2.core.AuthorizationGrantType;
import org.springframework.security.oauth2.core.OAuth2AccessToken;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.mysql.MySQLContainer;
import travel_agency.pick_trip.domain.auth.oauth2.CustomOAuth2UserService;
import travel_agency.pick_trip.domain.content.adapter.TourApiContentAdapter;
import travel_agency.pick_trip.domain.content.client.KakaoMobilityClient;
import travel_agency.pick_trip.domain.content.client.VisitorStatsClient;
import travel_agency.pick_trip.domain.content.client.dto.RegionVisitorResponse;
import travel_agency.pick_trip.domain.content.dto.response.NearbyContentResponse.NearbyContentItem;
import travel_agency.pick_trip.domain.content.entity.ContentCategory;
import travel_agency.pick_trip.domain.content.entity.DataStatus;
import travel_agency.pick_trip.domain.content.entity.TravelContent;
import travel_agency.pick_trip.domain.content.repository.RegionVisitorStatsRepository;
import travel_agency.pick_trip.domain.content.repository.TravelContentRepository;
import travel_agency.pick_trip.domain.content.service.VisitorStatsService;
import travel_agency.pick_trip.domain.region.Region;
import travel_agency.pick_trip.domain.user.entity.OAuthProvider;
import travel_agency.pick_trip.domain.user.repository.UserRepository;

/** 외부 응답을 기다리는 동안 DB 연결을 쥐고 있으면 연결이 5개뿐인 운영에서 다른 조회가 밀린다. */
@SpringBootTest
@AutoConfigureMockMvc
@Testcontainers
class ExternalCallConnectionTest {

    @Container
    @ServiceConnection
    static final MySQLContainer MYSQL = new MySQLContainer("mysql:8.4");

    @Autowired private MockMvc mockMvc;
    @Autowired private HikariDataSource dataSource;
    @Autowired private TravelContentRepository contents;
    @Autowired private RegionVisitorStatsRepository visitorStats;
    @Autowired private UserRepository users;
    @Autowired private VisitorStatsService visitorStatsService;
    @Autowired private CustomOAuth2UserService oAuth2UserService;

    @MockitoBean private TourApiContentAdapter tourApi;
    @MockitoBean private KakaoMobilityClient kakaoMobility;
    @MockitoBean private VisitorStatsClient visitorStatsClient;

    /** 외부 호출이 불리는 순간마다 쥐고 있던 DB 연결 수. */
    private final List<Integer> active = new CopyOnWriteArrayList<>();

    @Test
    @DisplayName("저장된 주변 장소의 도로 거리를 기다리는 동안 DB 연결을 쥐고 있지 않다.")
    void nearby_releasesConnectionWhileRouting() throws Exception {
        // given
        saveContent("near-origin", 35.0);
        saveContent("near-target", 35.005);
        givenRouting();

        // when
        mockMvc.perform(get("/api/v1/contents/near-origin/nearby"))
                // then
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.source").value("LOCAL"))
                .andExpect(jsonPath("$.items[0].contentId").value("near-target"));
        assertThat(active).containsExactly(0);
    }

    @Test
    @DisplayName("저장된 주변 장소가 없어 TourAPI로 찾는 동안에도 DB 연결을 쥐고 있지 않다.")
    void nearby_releasesConnectionWhileFallingBack() throws Exception {
        // given
        saveContent("far-origin", 36.5);
        given(tourApi.fetchNearby(anyString(), anyDouble(), anyDouble(), anyDouble(), anyInt())).willAnswer(inv -> {
            recordActive();
            return List.of(new NearbyContentItem("provider", "카페", "39", "주소", null, 36.505, 127.0,
                    ContentCategory.FOOD, null, "HADONG", 0.5));
        });
        givenRouting();

        // when
        mockMvc.perform(get("/api/v1/contents/far-origin/nearby"))
                // then
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.source").value("TOURAPI"))
                .andExpect(jsonPath("$.items[0].contentId").value("provider"));
        assertThat(active).containsExactly(0, 0);
    }

    @Test
    @DisplayName("방문자수를 여러 페이지 받는 동안 DB 연결을 쥐고 있지 않고, 다시 받으면 저장한 값을 고친다.")
    void collectMonth_releasesConnectionWhileFetching() {
        // given
        YearMonth month = YearMonth.of(2026, 6);
        List<RegionVisitorResponse> pages = new CopyOnWriteArrayList<>(
                List.of(visitors(1500, 100.0), visitors(1500, 100.0), visitors(1, 300.0)));
        given(visitorStatsClient.getLocalRegionVisitors(anyString(), anyString(), anyInt(), anyInt()))
                .willAnswer(inv -> {
                    recordActive();
                    return pages.remove(0);
                });
        visitorStatsService.collectMonth(month);

        // when
        Map<Region, Long> saved = visitorStatsService.collectMonth(month);

        // then
        assertThat(saved).containsExactly(Map.entry(Region.YEONGJU, 300L));
        assertThat(visitorStats.findByRegionOrderByStatMonthDesc(Region.YEONGJU)).singleElement()
                .satisfies(row -> assertThat(row.getVisitorCount()).isEqualTo(300L));
        assertThat(active).containsExactly(0, 0, 0);
    }

    @Test
    @DisplayName("소셜 로그인에서 사용자 정보를 기다리는 동안 DB 연결을 쥐고 있지 않고, 다시 로그인하면 프로필을 고친다.")
    void loadUser_releasesConnectionWhileFetchingProfile() throws Exception {
        // given
        List<String> names = new CopyOnWriteArrayList<>(List.of("처음", "바꾼 이름"));
        HttpServer provider = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        provider.createContext("/userinfo", exchange -> {
            recordActive();
            byte[] body = """
                    {"sub":"connection-test","name":"%s"}""".formatted(names.remove(0)).getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, body.length);
            exchange.getResponseBody().write(body);
            exchange.close();
        });
        provider.start();
        try {
            OAuth2UserRequest request = googleRequest(
                    "http://127.0.0.1:" + provider.getAddress().getPort() + "/userinfo");
            oAuth2UserService.loadUser(request);

            // when
            oAuth2UserService.loadUser(request);
        } finally {
            provider.stop(0);
        }

        // then
        assertThat(users.findByProviderAndProviderUserId(OAuthProvider.GOOGLE, "connection-test")).get()
                .satisfies(user -> assertThat(user.getNickname()).isEqualTo("바꾼 이름"));
        assertThat(active).containsExactly(0, 0);
    }

    private void recordActive() {
        active.add(dataSource.getHikariPoolMXBean().getActiveConnections());
    }

    private void givenRouting() {
        given(kakaoMobility.getMultiDestinationDirections(any())).willAnswer(inv -> {
            recordActive();
            return null;
        });
    }

    private void saveContent(String id, double latitude) {
        contents.save(TravelContent.builder().sourceContentId(id).title("장소 " + id).region(Region.HADONG)
                .category(ContentCategory.NATURE).contentTypeId("12").latitude(latitude).longitude(127.0)
                .dataStatus(DataStatus.ACTIVE).build());
    }

    private static RegionVisitorResponse visitors(int totalCount, double visitorCount) {
        return new RegionVisitorResponse(new RegionVisitorResponse.Response(
                new RegionVisitorResponse.Header("0000", "OK"),
                new RegionVisitorResponse.Body(new RegionVisitorResponse.Items(List.of(new RegionVisitorResponse.Item(
                        "47210", "영주시", "1", "월요일", "2", "외지인", visitorCount, "20260601"))),
                        1000, 1, totalCount)));
    }

    private static OAuth2UserRequest googleRequest(String userInfoUri) {
        ClientRegistration registration = ClientRegistration.withRegistrationId("google")
                .clientId("test").authorizationGrantType(AuthorizationGrantType.AUTHORIZATION_CODE)
                .redirectUri("http://localhost/callback").authorizationUri("http://localhost/authorize")
                .tokenUri("http://localhost/token").userInfoUri(userInfoUri).userNameAttributeName("sub").build();
        Instant now = Instant.now();
        return new OAuth2UserRequest(registration, new OAuth2AccessToken(
                OAuth2AccessToken.TokenType.BEARER, "test", now, now.plusSeconds(60)));
    }
}
