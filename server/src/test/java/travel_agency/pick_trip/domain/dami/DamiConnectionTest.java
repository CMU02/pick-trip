package travel_agency.pick_trip.domain.dami;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.BDDMockito.given;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.zaxxer.hikari.HikariDataSource;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.assertj.core.api.InstanceOfAssertFactories;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.servlet.handler.WebRequestHandlerInterceptorAdapter;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;
import org.springframework.web.util.ServletRequestPathUtils;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.mysql.MySQLContainer;
import travel_agency.pick_trip.domain.content.entity.ContentCategory;
import travel_agency.pick_trip.domain.content.entity.ContentDetail;
import travel_agency.pick_trip.domain.content.entity.DataStatus;
import travel_agency.pick_trip.domain.content.entity.FamilyTag;
import travel_agency.pick_trip.domain.content.entity.IndoorOutdoor;
import travel_agency.pick_trip.domain.content.entity.TravelContent;
import travel_agency.pick_trip.domain.content.entity.WalkingLevel;
import travel_agency.pick_trip.domain.content.repository.TravelContentRepository;
import travel_agency.pick_trip.domain.dami.dto.response.DamiMood;
import travel_agency.pick_trip.domain.dami.service.DamiTools;
import travel_agency.pick_trip.domain.dami.ui.DamiUiAssembler;
import travel_agency.pick_trip.domain.region.Region;
import travel_agency.pick_trip.infra.ai.dami.DamiAiClient;
import travel_agency.pick_trip.infra.ai.dami.DamiModelReply;
import travel_agency.pick_trip.infra.ai.dami.DamiModelReply.ModelPlace;
import travel_agency.pick_trip.infra.ai.dami.DamiModelReply.ModelUiBlock;

/** 모델은 몇 초씩 걸려, 기다리는 동안 DB 연결을 쥐고 있으면 연결이 5개뿐인 운영에서 다른 조회가 밀린다. */
@SpringBootTest
@AutoConfigureMockMvc
@Testcontainers
class DamiConnectionTest {

    @Container
    @ServiceConnection
    static final MySQLContainer MYSQL = new MySQLContainer("mysql:8.4");

    @Autowired private MockMvc mockMvc;
    @Autowired private HikariDataSource dataSource;
    @Autowired private TravelContentRepository contents;
    @Autowired @Qualifier("requestMappingHandlerMapping") private RequestMappingHandlerMapping handlerMapping;

    @MockitoBean private DamiAiClient aiClient;

    @Test
    @DisplayName("모델을 부를 때와 도구를 쓴 뒤에 DB 연결을 쥐고 있지 않고, 휴무·상세·카드를 모두 읽어 답한다.")
    void message_releasesConnectionWhileModelRuns() throws Exception {
        // given
        save("1", "매주 월요일 휴무");
        save("2", "연중무휴");
        List<Integer> active = new ArrayList<>();
        List<Object> toolResults = new ArrayList<>();
        given(aiClient.reply(any(), any(), anyBoolean(), any())).willAnswer(inv -> {
            DamiTools tools = inv.getArgument(1);
            active.add(activeConnections());
            toolResults.add(tools.findPlaces("HADONG", null, null, null, null, null, null, null, null));
            active.add(activeConnections());
            toolResults.add(tools.getPlaceDetail("2"));
            active.add(activeConnections());
            return new DamiModelReply("여기는 어때요?", DamiMood.happy, List.of(new ModelPlace("2", "이유")), List.of(),
                    List.of(), List.of(new ModelUiBlock("PlaceCard", null, null, null, null)));
        });
        LocalDate monday = LocalDate.now().plusDays(14).with(DayOfWeek.MONDAY);

        // when
        mockMvc.perform(post("/api/v1/dami/messages").contentType(MediaType.APPLICATION_JSON)
                        .header("X-Device-Id", "connection-test").content("""
                                {"message":"추천해 줘","history":[],"today":"%s","supportedCatalogIds":["%s"],
                                 "trip":{"region":"HADONG","tripDate":{"startDate":"%s","nights":0},
                                         "basket":[{"contentId":"1"}]}}
                                """.formatted(LocalDate.now(), DamiUiAssembler.CATALOG_ID, monday)))
                // then
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.step").value("CLOSED"))
                .andExpect(jsonPath("$.places[0].content.contentId").value("2"))
                .andExpect(jsonPath("$.a2ui[0].createSurface").exists());
        assertThat(active).containsExactly(0, 0, 0);
        assertThat(toolResults.get(0)).asInstanceOf(InstanceOfAssertFactories.LIST).hasSize(1);
        assertThat(toolResults.get(1)).isInstanceOfSatisfying(DamiTools.PlaceDetail.class,
                detail -> assertThat(detail.familyTags()).containsExactly(FamilyTag.values()[0].name()));
    }

    @Test
    @DisplayName("요청 동안 영속성 컨텍스트를 여는 것은 외부 응답을 기다리는 담이 메시지·일정 생성·다시 생성·주변 장소에서만 빠진다.")
    void openInView_excludedOnlyWhereExternalCallIsAwaited() throws Exception {
        assertThat(opensInView("POST", "/api/v1/dami/messages")).isFalse();
        assertThat(opensInView("POST", "/api/v1/itineraries/generate")).isFalse();
        assertThat(opensInView("POST", "/api/v1/itineraries/" + UUID.randomUUID() + "/regenerate")).isFalse();
        assertThat(opensInView("GET", "/api/v1/contents/1/nearby")).isFalse();
        assertThat(opensInView("GET", "/api/v1/contents")).isTrue();
        assertThat(opensInView("GET", "/api/v1/contents/1")).isTrue();
        assertThat(opensInView("GET", "/api/v1/itineraries/" + UUID.randomUUID())).isTrue();
    }

    private boolean opensInView(String method, String path) throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest(method, path);
        ServletRequestPathUtils.parseAndCache(request);
        return handlerMapping.getHandler(request).getInterceptorList().stream()
                .anyMatch(WebRequestHandlerInterceptorAdapter.class::isInstance);
    }

    private int activeConnections() {
        return dataSource.getHikariPoolMXBean().getActiveConnections();
    }

    private void save(String id, String restDate) {
        TravelContent content = TravelContent.builder().sourceContentId(id).title("장소" + id).region(Region.HADONG)
                .category(ContentCategory.NATURE).contentTypeId("12").latitude(35.0).longitude(127.0)
                .dataStatus(DataStatus.ACTIVE).build();
        ContentDetail detail = ContentDetail.builder().restDate(restDate).build();
        content.assignDetail(detail);
        detail.updateTraits(WalkingLevel.EASY, IndoorOutdoor.values()[0], Set.of(FamilyTag.values()[0]), null);
        contents.save(content);
    }
}
