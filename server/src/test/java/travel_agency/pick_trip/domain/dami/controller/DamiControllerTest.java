package travel_agency.pick_trip.domain.dami.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.BDDMockito.given;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import travel_agency.pick_trip.domain.dami.dto.request.DamiMessageRequest;
import travel_agency.pick_trip.domain.dami.dto.response.DamiMessageResponse;
import travel_agency.pick_trip.domain.dami.dto.response.DamiMood;
import travel_agency.pick_trip.gloal.error.exception.DamiException;
import travel_agency.pick_trip.domain.dami.service.DamiService;
import travel_agency.pick_trip.domain.dami.ui.DamiUiAssembler;
import travel_agency.pick_trip.gloal.error.ErrorCode;
import travel_agency.pick_trip.gloal.error.GlobalExceptionHandler;

@ExtendWith(MockitoExtension.class)
class DamiControllerTest {

    @Mock private DamiService damiService;
    @InjectMocks private DamiController controller;

    private MockMvc mockMvc;

    @BeforeEach
    void setUp() {
        mockMvc = MockMvcBuilders.standaloneSetup(controller)
                .setControllerAdvice(new GlobalExceptionHandler()).build();
    }

    private static String body(String message, int history, int basket) {
        String turns = "{\"user\":\"q\"},".repeat(history);
        if (history > 0) {
            turns = turns.substring(0, turns.length() - 1);
        }
        String items = "{\"contentId\":\"1\"},".repeat(basket);
        if (basket > 0) {
            items = items.substring(0, items.length() - 1);
        }
        return "{\"message\":\"" + message + "\",\"history\":[" + turns + "],"
                + "\"trip\":{\"basket\":[" + items + "]},\"today\":\"2026-12-12\"}";
    }

    private ResultActions call(String body, String deviceId) throws Exception {
        var req = post("/api/v1/dami/messages").contentType(MediaType.APPLICATION_JSON).content(body);
        if (deviceId != null) {
            req.header("X-Device-Id", deviceId);
        }
        return mockMvc.perform(req);
    }

    @Test
    void guestWithDeviceId_ok() throws Exception {
        given(damiService.reply(any(), eq(null), eq("dev-1"))).willReturn(
                new DamiMessageResponse("안녕", DamiMood.happy, List.of(), List.of(), List.of(), List.of(), false));
        call(body("안녕", 0, 0), "dev-1").andExpect(status().isOk()).andExpect(jsonPath("$.text").value("안녕"));
    }

    @Test
    void message_withoutSupportedCatalogIds_returnsEmptyA2ui() throws Exception {
        // 지금 앱(구버전)은 supportedCatalogIds 를 보내지 않는다. 응답에는 기존 필드가 모두 있고 a2ui 는 빈 배열이다.
        given(damiService.reply(any(), eq(null), eq("dev-1"))).willReturn(
                new DamiMessageResponse("안녕", DamiMood.happy, List.of(), List.of(), List.of(), List.of(), false));
        call(body("안녕", 0, 0), "dev-1").andExpect(status().isOk())
                .andExpect(jsonPath("$.text").value("안녕"))
                .andExpect(jsonPath("$.mood").value("happy"))
                .andExpect(jsonPath("$.places").isArray())
                .andExpect(jsonPath("$.actions").isArray())
                .andExpect(jsonPath("$.suggestions").isArray())
                .andExpect(jsonPath("$.missing").isArray())
                .andExpect(jsonPath("$.readyToPlan").value(false))
                .andExpect(jsonPath("$.a2ui").isArray())
                .andExpect(jsonPath("$.a2ui").isEmpty());

        ArgumentCaptor<DamiMessageRequest> sent = ArgumentCaptor.forClass(DamiMessageRequest.class);
        verify(damiService).reply(sent.capture(), eq(null), eq("dev-1"));
        assertThat(sent.getValue().supportedCatalogIds()).isNull();
        assertThat(sent.getValue().supportsCatalog(DamiUiAssembler.CATALOG_ID)).isFalse();
    }

    private static String catalogBody(String idsJson) {
        return "{\"message\":\"hi\",\"history\":[],\"trip\":{\"basket\":[]},"
                + "\"today\":\"2026-12-12\",\"supportedCatalogIds\":[" + idsJson + "]}";
    }

    @Test
    void message_withSupportedCatalogId_reachesServiceAsSupported() throws Exception {
        given(damiService.reply(any(), eq(null), eq("d"))).willReturn(
                new DamiMessageResponse("hi", DamiMood.happy, List.of(), List.of(), List.of(), List.of(), false));

        call(catalogBody("\"pick-trip:dami-travel/1\""), "d").andExpect(status().isOk());

        ArgumentCaptor<DamiMessageRequest> sent = ArgumentCaptor.forClass(DamiMessageRequest.class);
        verify(damiService).reply(sent.capture(), eq(null), eq("d"));
        assertThat(sent.getValue().supportsCatalog(DamiUiAssembler.CATALOG_ID)).isTrue();
    }

    @Test
    void message_blankCatalogId_returns400() throws Exception {
        call(catalogBody("\"\""), "d").andExpect(status().isBadRequest());
        verifyNoInteractions(damiService);
    }

    @Test
    void message_catalogId65Chars_returns400() throws Exception {
        call(catalogBody("\"" + "a".repeat(65) + "\""), "d").andExpect(status().isBadRequest());
        verifyNoInteractions(damiService);
    }

    @Test
    void message_tooManyCatalogIds_returns400() throws Exception {
        String ids = "\"c1\",\"c2\",\"c3\",\"c4\",\"c5\",\"c6\"";
        String body = "{\"message\":\"hi\",\"history\":[],\"trip\":{\"basket\":[]},"
                + "\"today\":\"2026-12-12\",\"supportedCatalogIds\":[" + ids + "]}";
        call(body, "d").andExpect(status().isBadRequest());
    }

    @Test
    void guestWithoutDeviceId_returns400() throws Exception {
        given(damiService.reply(any(), eq(null), eq(null)))
                .willThrow(new DamiException(ErrorCode.DAMI_DEVICE_ID_REQUIRED));
        call(body("안녕", 0, 0), null).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("DAMI_DEVICE_ID_REQUIRED"));
    }

    @Test
    void message501Chars_returns400() throws Exception {
        call(body("a".repeat(501), 0, 0), "d").andExpect(status().isBadRequest());
    }

    @Test
    void history21Turns_returns400() throws Exception {
        call(body("hi", 21, 0), "d").andExpect(status().isBadRequest());
    }

    @Test
    void basket31_returns400() throws Exception {
        call(body("hi", 0, 31), "d").andExpect(status().isBadRequest());
    }

    @Test
    void rateLimited_returns429WithCode() throws Exception {
        given(damiService.reply(any(), eq(null), eq("d")))
                .willThrow(new DamiException(ErrorCode.DAMI_RATE_LIMITED));
        call(body("hi", 0, 0), "d").andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.code").value("DAMI_RATE_LIMITED"));
    }

    @Test
    void timeout_returns504WithCode() throws Exception {
        // 담이 쪽 상류(Haiku) 응답이 늦은 것이라 408(클라이언트가 늦음)이 아니라 504다.
        given(damiService.reply(any(), eq(null), eq("d")))
                .willThrow(new DamiException(ErrorCode.DAMI_TIMEOUT));
        call(body("hi", 0, 0), "d").andExpect(status().isGatewayTimeout())
                .andExpect(jsonPath("$.code").value("DAMI_TIMEOUT"));
    }
}
