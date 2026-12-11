package travel_agency.pick_trip.domain.recommendation.controller;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.BDDMockito.given;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import travel_agency.pick_trip.domain.recommendation.dto.response.RecommendationResponse;
import travel_agency.pick_trip.domain.recommendation.service.RecommendationService;
import travel_agency.pick_trip.gloal.error.GlobalExceptionHandler;

@ExtendWith(MockitoExtension.class)
class RecommendationControllerTest {

    @Mock private RecommendationService recommendationService;
    @InjectMocks private RecommendationController controller;

    private MockMvc mockMvc;

    @BeforeEach
    void setUp() {
        mockMvc = MockMvcBuilders.standaloneSetup(controller)
                .setControllerAdvice(new GlobalExceptionHandler()).build();
    }

    private org.springframework.test.web.servlet.ResultActions call(String body) throws Exception {
        return mockMvc.perform(post("/api/v1/recommendations")
                .contentType(MediaType.APPLICATION_JSON).content(body));
    }

    @Test
    void validRequest_returns200() throws Exception {
        given(recommendationService.recommend(any())).willReturn(new RecommendationResponse(List.of()));
        call("{\"region\":\"HADONG\",\"duration\":2}")
                .andExpect(status().isOk()).andExpect(jsonPath("$.items").isArray());
    }

    @Test
    void missingRegion_returns400() throws Exception {
        call("{\"duration\":2}").andExpect(status().isBadRequest());
    }

    @Test
    void unknownRegion_returns400() throws Exception {
        call("{\"region\":\"BUSAN\",\"duration\":2}").andExpect(status().isBadRequest());
    }

    @Test
    void zeroDuration_returns400() throws Exception {
        call("{\"region\":\"HADONG\",\"duration\":0}").andExpect(status().isBadRequest());
    }

    @Test
    void size51_returns400() throws Exception {
        call("{\"region\":\"HADONG\",\"duration\":2,\"size\":51}").andExpect(status().isBadRequest());
    }

    @Test
    void duration32_returns400() throws Exception {
        call("{\"region\":\"HADONG\",\"duration\":32}").andExpect(status().isBadRequest());
    }

    @Test
    void nullExcludeElement_returns400() throws Exception {
        call("{\"region\":\"HADONG\",\"duration\":2,\"excludeContentIds\":[null]}")
                .andExpect(status().isBadRequest());
    }

    @Test
    void size50_returns200() throws Exception {
        given(recommendationService.recommend(any())).willReturn(new RecommendationResponse(List.of()));
        call("{\"region\":\"HADONG\",\"duration\":2,\"size\":50}").andExpect(status().isOk());
    }
}
