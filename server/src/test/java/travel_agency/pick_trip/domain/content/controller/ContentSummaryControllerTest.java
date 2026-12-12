package travel_agency.pick_trip.domain.content.controller;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.BDDMockito.given;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.List;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import travel_agency.pick_trip.domain.content.dto.response.ContentSummaryResponse;
import travel_agency.pick_trip.domain.content.entity.ContentCategory;
import travel_agency.pick_trip.domain.content.service.ContentSummaryService;
import travel_agency.pick_trip.gloal.error.GlobalExceptionHandler;

@ExtendWith(MockitoExtension.class)
class ContentSummaryControllerTest {

    @Mock private ContentSummaryService contentSummaryService;
    @InjectMocks private ContentSummaryController controller;

    private MockMvc mockMvc;

    @BeforeEach
    void setUp() {
        mockMvc = MockMvcBuilders.standaloneSetup(controller)
                .setControllerAdvice(new GlobalExceptionHandler()).build();
    }

    private ResultActions call(String body) throws Exception {
        return mockMvc.perform(post("/api/v1/contents/summaries")
                .contentType(MediaType.APPLICATION_JSON).content(body));
    }

    @Test
    void summaries_ok() throws Exception {
        given(contentSummaryService.findSummaries(any())).willReturn(List.of(
                new ContentSummaryResponse("a", "t", 12, "addr", null, 35.1, 127.6,
                        ContentCategory.FOOD, "s", true, "HADONG", null)));
        call("{\"contentIds\":[\"a\"]}")
                .andExpect(status().isOk()).andExpect(jsonPath("$.items[0].contentId").value("a"));
    }

    @Test
    void emptyIds_returns400() throws Exception {
        call("{\"contentIds\":[]}").andExpect(status().isBadRequest());
    }

    @Test
    void over30Ids_returns400() throws Exception {
        String ids = IntStream.range(0, 31).mapToObj(i -> "\"" + i + "\"").collect(Collectors.joining(","));
        call("{\"contentIds\":[" + ids + "]}").andExpect(status().isBadRequest());
    }

    @Test
    void nullElement_returns400() throws Exception {
        call("{\"contentIds\":[\"a\",null]}").andExpect(status().isBadRequest());
    }
}
