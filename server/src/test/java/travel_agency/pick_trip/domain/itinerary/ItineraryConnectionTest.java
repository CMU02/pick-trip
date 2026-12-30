package travel_agency.pick_trip.domain.itinerary;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.nullValue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyDouble;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.BDDMockito.given;
import static org.mockito.BDDMockito.then;
import static org.mockito.Mockito.never;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.zaxxer.hikari.HikariDataSource;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.stream.IntStream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.mysql.MySQLContainer;
import travel_agency.pick_trip.domain.basket.entity.Basket;
import travel_agency.pick_trip.domain.basket.entity.BasketItem;
import travel_agency.pick_trip.domain.basket.entity.Priority;
import travel_agency.pick_trip.domain.basket.entity.TravelCondition;
import travel_agency.pick_trip.domain.basket.repository.BasketRepository;
import travel_agency.pick_trip.domain.content.adapter.TourApiContentAdapter;
import travel_agency.pick_trip.domain.content.client.KakaoMobilityClient;
import travel_agency.pick_trip.domain.content.dto.response.ContentDetailResponse;
import travel_agency.pick_trip.domain.content.dto.response.NearbyContentResponse.NearbyContentItem;
import travel_agency.pick_trip.domain.content.entity.ContentCategory;
import travel_agency.pick_trip.domain.content.entity.DataStatus;
import travel_agency.pick_trip.domain.content.entity.TravelContent;
import travel_agency.pick_trip.domain.content.repository.TravelContentRepository;
import travel_agency.pick_trip.domain.itinerary.client.ElevationClient;
import travel_agency.pick_trip.domain.itinerary.client.dto.ElevationResponse;
import travel_agency.pick_trip.domain.itinerary.dto.request.SaveItineraryRequest;
import travel_agency.pick_trip.domain.itinerary.dto.response.ItineraryResponse;
import travel_agency.pick_trip.domain.itinerary.repository.ItineraryRepository;
import travel_agency.pick_trip.domain.itinerary.service.ItineraryService;
import travel_agency.pick_trip.domain.region.Region;
import travel_agency.pick_trip.gloal.error.ErrorCode;
import travel_agency.pick_trip.gloal.error.exception.ItineraryException;
import travel_agency.pick_trip.gloal.jwt.JwtUserInfo;
import travel_agency.pick_trip.gloal.jwt.JwtUtil;
import travel_agency.pick_trip.infra.ai.AiItineraryClient;
import travel_agency.pick_trip.infra.ai.dto.AiItineraryRequest;
import travel_agency.pick_trip.infra.ai.dto.AiItineraryResult;
import travel_agency.pick_trip.infra.ai.dto.AiItineraryResult.AiDay;
import travel_agency.pick_trip.infra.ai.dto.AiItineraryResult.AiItem;

/** AI 답은 수십 초까지 걸려, 기다리는 동안 DB 연결을 쥐고 있으면 연결이 5개뿐인 운영에서 다른 조회가 밀린다. */
@SpringBootTest
@AutoConfigureMockMvc
@Testcontainers
class ItineraryConnectionTest {

    private static final String BASE = "/api/v1/itineraries";

    @Container
    @ServiceConnection
    static final MySQLContainer MYSQL = new MySQLContainer("mysql:8.4");

    @Autowired private MockMvc mockMvc;
    @Autowired private HikariDataSource dataSource;
    @Autowired private JwtUtil jwtUtil;
    @Autowired private BasketRepository baskets;
    @Autowired private TravelContentRepository contents;
    @Autowired private ItineraryRepository itineraries;
    @Autowired private ItineraryService itineraryService;

    @MockitoBean private AiItineraryClient aiClient;
    @MockitoBean private TourApiContentAdapter tourApi;
    @MockitoBean private KakaoMobilityClient kakaoMobility;
    @MockitoBean private ElevationClient elevationClient;

    private final UUID userId = UUID.randomUUID();
    /** 외부 호출마다, 불리는 순간 쥐고 있던 DB 연결 수의 최댓값. */
    private final Map<String, Integer> activeByCall = new ConcurrentHashMap<>();

    @BeforeEach
    void setUp() {
        given(tourApi.fetchDetail(anyString())).willAnswer(inv -> {
            record("상세");
            return detail(inv.getArgument(0));
        });
        given(tourApi.fetchNearby(anyString(), anyDouble(), anyDouble(), anyDouble(), anyInt())).willAnswer(inv -> {
            record("근처");
            return List.of(new NearbyContentItem("cafe", "카페", "39", "주소", null, 35.006, 127.0,
                    ContentCategory.FOOD, null, "HADONG", 0.1));
        });
        given(kakaoMobility.getMultiDestinationDirections(any())).willAnswer(inv -> {
            record("길찾기");
            return null;
        });
        // 첫 좌표만 낮게 두어, 도보 안에서 오르막 뒤 휴식 장소를 찾게 한다.
        given(elevationClient.getElevations(anyString())).willAnswer(inv -> {
            record("고도");
            int count = inv.<String>getArgument(0).split("\\|").length;
            return new ElevationResponse("OK", IntStream.range(0, count)
                    .mapToObj(i -> new ElevationResponse.Result(i == 0 ? 0.0 : 500.0)).toList());
        });
    }

    @Test
    @DisplayName("일정을 만드는 동안 AI와 외부 API를 기다릴 때 DB 연결을 쥐고 있지 않다.")
    void generate_releasesConnectionWhileWaiting() throws Exception {
        // given
        saveBasket();
        contents.save(TravelContent.builder().sourceContentId("extra").title("추가 장소").region(Region.HADONG)
                .category(ContentCategory.NATURE).contentTypeId("12").dataStatus(DataStatus.ACTIVE).build());
        givenAi(() -> { }, "a", "b", "extra");

        // when
        ResultActions result = call(post(BASE + "/generate").content("""
                {"mode":"AUGMENT","startContentId":"a","travelModes":["CAR","TRANSIT"]}"""));

        // then
        result.andExpect(status().isOk())
                .andExpect(jsonPath("$.title").value("새 일정"))
                .andExpect(jsonPath("$.variants.length()").value(2))
                .andExpect(jsonPath("$.days[0].items[?(@.contentId == 'extra')]").exists())
                .andExpect(jsonPath("$.variants[1].days[0].items[?(@.contentId == 'cafe')]").exists());
        assertThat(activeByCall).containsExactlyInAnyOrderEntriesOf(
                Map.of("상세", 0, "AI", 0, "고도", 0, "길찾기", 0, "근처", 0));
        ArgumentCaptor<AiItineraryRequest> request = ArgumentCaptor.forClass(AiItineraryRequest.class);
        then(aiClient).should().generate(request.capture());
        assertThat(request.getValue().companions()).containsExactly(TravelCondition.WITH_CHILD.getLabel());
        assertThat(request.getValue().extraCandidates()).isNotEmpty();
    }

    @Test
    @DisplayName("일정을 다시 만드는 동안에도 DB 연결을 쥐고 있지 않고, 새 구성으로 덮어쓴다.")
    void regenerate_releasesConnectionWhileWaiting() throws Exception {
        // given
        saveBasket();
        UUID id = saveItinerary(userId);
        givenAi(() -> { }, "a", "b");

        // when
        ResultActions result = call(post(BASE + "/{id}/regenerate", id));

        // then
        result.andExpect(status().isOk()).andExpect(jsonPath("$.title").value("새 일정"));
        assertThat(activeByCall).containsExactlyInAnyOrderEntriesOf(
                Map.of("상세", 0, "AI", 0, "고도", 0, "길찾기", 0));
        assertStored(id, "새 일정", "a", "b");
    }

    @Test
    @DisplayName("남의 일정이나 없는 일정이면 AI를 부르지 않고 못 찾았다고 답한다.")
    void regenerate_rejectsBeforeCallingAi() throws Exception {
        // given
        saveBasket();
        UUID others = saveItinerary(UUID.randomUUID());

        for (UUID id : List.of(others, UUID.randomUUID())) {
            // when
            ResultActions result = call(post(BASE + "/{id}/regenerate", id));

            // then
            result.andExpect(status().isNotFound()).andExpect(jsonPath("$.code").value("ITINERARY_NOT_FOUND"));
        }
        then(aiClient).should(never()).generate(any());
    }

    @Test
    @DisplayName("AI가 실패하면 저장된 일정을 그대로 둔다.")
    void regenerate_keepsItineraryWhenAiFails() throws Exception {
        // given
        saveBasket();
        UUID id = saveItinerary(userId);
        ItineraryResponse before = itineraryService.getItinerary(userId, id);
        given(aiClient.generate(any())).willThrow(new ItineraryException(ErrorCode.ITINERARY_PROVIDER_FAILED));

        // when
        ResultActions result = call(post(BASE + "/{id}/regenerate", id));

        // then
        result.andExpect(status().isBadGateway()).andExpect(jsonPath("$.code").value("ITINERARY_PROVIDER_FAILED"));
        assertThat(itineraryService.getItinerary(userId, id)).isEqualTo(before);
    }

    @Test
    @DisplayName("AI를 기다리는 동안 지운 일정은 되살리지 않고 못 찾았다고 답한다.")
    void regenerate_doesNotReviveDeletedItinerary() throws Exception {
        // given
        saveBasket();
        UUID id = saveItinerary(userId);
        givenAi(() -> callFromOtherRequest(delete(BASE + "/{id}", id)), "a", "b");

        // when
        ResultActions result = call(post(BASE + "/{id}/regenerate", id));

        // then
        result.andExpect(status().isNotFound()).andExpect(jsonPath("$.code").value("ITINERARY_NOT_FOUND"));
        assertThat(itineraries.existsById(id)).isFalse();
    }

    @Test
    @DisplayName("AI를 기다리는 동안 수정한 일정도 다시 만든 구성으로 덮어쓴다.")
    void regenerate_overwritesItineraryModifiedWhileWaiting() throws Exception {
        // given
        saveBasket();
        UUID id = saveItinerary(userId);
        givenAi(() -> callFromOtherRequest(patch(BASE + "/{id}", id).content("""
                {"title":"고친 일정","region":"HADONG","duration":1,"days":[{"dayIndex":1,"items":[
                  {"contentId":"edited","title":"고친 장소","order":1,"pinned":false}]}]}""")), "a", "b");

        // when
        ResultActions result = call(post(BASE + "/{id}/regenerate", id));

        // then
        result.andExpect(status().isOk());
        assertStored(id, "새 일정", "a", "b");
    }

    @Test
    @DisplayName("수정한 답에 새로 만든 날과 장소의 id를 담고, 장소만 바꿔도 수정 시각을 새로 적는다.")
    void modify_returnsStoredIds() throws Exception {
        // given
        UUID id = saveItinerary(userId);
        LocalDateTime before = itineraryService.getItinerary(userId, id).lastModifiedAt();

        // when - 제목은 그대로 두고 장소만 바꾼다
        String body = call(patch(BASE + "/{id}", id).content("""
                {"title":"저장한 일정","region":"HADONG","duration":1,"days":[{"dayIndex":1,"items":[
                  {"contentId":"a","title":"장소 a","order":1,"pinned":false},
                  {"contentId":"b","title":"장소 b","order":2,"pinned":false}]}]}"""))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();

        // then
        ItineraryResponse stored = itineraryService.getItinerary(userId, id);
        assertThat(JsonPath.<List<String>>read(body, "$.days[*].dayId"))
                .containsExactly(stored.days().getFirst().dayId().toString());
        assertThat(JsonPath.<List<String>>read(body, "$.days[*].items[*].itemId"))
                .containsExactlyElementsOf(stored.days().getFirst().items().stream()
                        .map(item -> item.itemId().toString()).toList());
        assertThat(stored.lastModifiedAt()).isAfter(before);
    }

    @Test
    @DisplayName("다시 만든 답에도 새 날과 장소의 id를 담는다.")
    void regenerate_returnsStoredIds() throws Exception {
        // given
        saveBasket();
        UUID id = saveItinerary(userId);
        givenAi(() -> { }, "a", "b");

        // when
        ResultActions result = call(post(BASE + "/{id}/regenerate", id));

        // then
        result.andExpect(status().isOk())
                .andExpect(jsonPath("$.days[0].dayId").isNotEmpty())
                .andExpect(jsonPath("$.days[0].items[0].itemId").isNotEmpty())
                .andExpect(jsonPath("$.days[0].items[1].itemId").isNotEmpty());
    }

    @Test
    @DisplayName("저장한 이동 수단은 다시 조회해도 남고, 수정할 때 보내지 않으면 그대로, 보내면 바뀐다.")
    void travelMode_survivesSaveAndModify() throws Exception {
        // given
        UUID id = saveWithTravelMode("TRANSIT");
        assertTravelMode(id, "TRANSIT");

        // when & then: 필드를 모르는 예전 앱의 수정
        call(patch(BASE + "/{id}", id).content(itineraryJson("")))
                .andExpect(status().isOk()).andExpect(jsonPath("$.travelMode").value("TRANSIT"));
        assertTravelMode(id, "TRANSIT");

        // when & then: 이동 수단을 바꾼 수정
        call(patch(BASE + "/{id}", id).content(itineraryJson("\"travelMode\":\"CAR\",")))
                .andExpect(status().isOk()).andExpect(jsonPath("$.travelMode").value("CAR"));
        assertTravelMode(id, "CAR");
    }

    @Test
    @DisplayName("이동 수단 없이 저장하면 추측하지 않고 null로 답한다.")
    void travelMode_isNullWhenOmitted() throws Exception {
        // when
        ResultActions result = call(post(BASE).content(itineraryJson("")));

        // then
        String body = result.andExpect(status().isCreated()).andExpect(jsonPath("$.travelMode").value(nullValue()))
                .andReturn().getResponse().getContentAsString();
        call(get(BASE + "/{id}", JsonPath.<String>read(body, "$.itineraryId")))
                .andExpect(jsonPath("$.travelMode").value(nullValue()));
    }

    @Test
    @DisplayName("다시 만들면 이동 수단도 새로 만든 첫 안의 것으로 바뀐다.")
    void regenerate_replacesTravelMode() throws Exception {
        // given
        saveBasket();
        UUID id = saveWithTravelMode("TRANSIT");
        givenAi(() -> { }, "a", "b");

        // when
        ResultActions result = call(post(BASE + "/{id}/regenerate", id));

        // then
        result.andExpect(status().isOk()).andExpect(jsonPath("$.travelMode").value("CAR"));
        assertTravelMode(id, "CAR");
    }

    private UUID saveWithTravelMode(String travelMode) throws Exception {
        String body = call(post(BASE).content(itineraryJson("\"travelMode\":\"" + travelMode + "\",")))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        return UUID.fromString(JsonPath.read(body, "$.itineraryId"));
    }

    private void assertTravelMode(UUID id, String expected) throws Exception {
        call(get(BASE + "/{id}", id)).andExpect(status().isOk()).andExpect(jsonPath("$.travelMode").value(expected));
    }

    private static String itineraryJson(String extraFields) {
        return """
                {"title":"하동 여행","region":"HADONG","duration":1,%s"days":[{"dayIndex":1,"items":[
                  {"contentId":"a","title":"장소 a","order":1,"pinned":false}]}]}""".formatted(extraFields);
    }

    private void record(String call) {
        activeByCall.merge(call, dataSource.getHikariPoolMXBean().getActiveConnections(), Math::max);
    }

    private void givenAi(Runnable whileWaiting, String... contentIds) {
        given(aiClient.generate(any())).willAnswer(inv -> {
            record("AI");
            whileWaiting.run();
            return new AiItineraryResult("새 일정", List.of(new AiDay(1, IntStream.range(0, contentIds.length)
                    .mapToObj(i -> new AiItem(contentIds[i], i + 1, "이유")).toList())));
        });
    }

    private ResultActions call(MockHttpServletRequestBuilder request) throws Exception {
        String token = jwtUtil.generateAccessToken(new JwtUserInfo(userId, "담이", "test@example.com", "USER"), UUID.randomUUID());
        return mockMvc.perform(request.contentType(MediaType.APPLICATION_JSON)
                .header("Authorization", "Bearer " + token));
    }

    /** 기다리는 요청의 트랜잭션에 섞이지 않게 다른 스레드에서 보낸다. */
    private void callFromOtherRequest(MockHttpServletRequestBuilder request) {
        CompletableFuture.runAsync(() -> {
            try {
                call(request).andExpect(status().is2xxSuccessful());
            } catch (Exception e) {
                throw new IllegalStateException(e);
            }
        }).join();
    }

    private void assertStored(UUID id, String title, String... contentIds) {
        ItineraryResponse stored = itineraryService.getItinerary(userId, id);
        assertThat(stored.title()).isEqualTo(title);
        assertThat(stored.days()).singleElement().satisfies(day -> assertThat(day.items())
                .extracting(ItineraryResponse.Item::contentId).containsExactlyInAnyOrder(contentIds));
    }

    private void saveBasket() {
        Basket basket = Basket.builder().userId(userId).build();
        basket.updateConditions(Region.HADONG, LocalDate.now().plusDays(14), 1, Set.of(TravelCondition.WITH_CHILD));
        for (String id : List.of("a", "b")) {
            basket.addItem(BasketItem.builder().contentId(id).title("장소 " + id).contentTypeId("12")
                    .priority(Priority.MUST_VISIT).build());
        }
        baskets.save(basket);
    }

    private UUID saveItinerary(UUID ownerId) {
        return itineraryService.save(ownerId, new SaveItineraryRequest("저장한 일정", Region.HADONG,
                LocalDate.now().plusDays(14), 1, null, List.of(new SaveItineraryRequest.DayRequest(1, List.of(
                        new SaveItineraryRequest.ItemRequest("old", "예전 장소", 1, "이유", false, null, null, null, null)),
                null, null)))).itineraryId();
    }

    private static ContentDetailResponse detail(String id) {
        double latitude = Map.of("a", 35.0, "b", 35.005).getOrDefault(id, 35.01);
        return new ContentDetailResponse(id, "장소 " + id, 12, "주소", null, null, latitude, 127.0, null, null, null,
                null, null, null, null, null, false, "TourAPI", List.of(), ContentCategory.NATURE, false, "HADONG", null);
    }
}
