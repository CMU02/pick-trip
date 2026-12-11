package travel_agency.pick_trip.domain.content.client.dto;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

@DisplayName("TourAPI 응답 역직렬화")
class TourApiErrorResponseDeserializationTest {

    /** {@code TourApiFeignConfig#tourApiDecoder} 와 동일한 설정. */
    private final ObjectMapper objectMapper = new ObjectMapper()
            .configure(DeserializationFeature.ACCEPT_SINGLE_VALUE_AS_ARRAY, true)
            .configure(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES, false)
            .configure(DeserializationFeature.ACCEPT_EMPTY_STRING_AS_NULL_OBJECT, true);

    private static final String ERROR_JSON = """
            {"response":{"header":{"resultCode":"22","resultMsg":"LIMITED_NUMBER_OF_SERVICE_REQUESTS_EXCEEDS_ERROR"},
            "body":""}}
            """;

    @Test
    @DisplayName("소개 정보 오류 응답의 결과코드를 읽는다")
    void introErrorHeader() throws Exception {
        TourApiDetailIntroResponse response = objectMapper.readValue(ERROR_JSON, TourApiDetailIntroResponse.class);

        assertThat(response.isError()).isTrue();
        assertThat(response.resultCode()).isEqualTo("22");
    }

    @Test
    @DisplayName("이미지 오류 응답의 결과코드를 읽는다")
    void imageErrorHeader() throws Exception {
        TourApiDetailImageResponse response = objectMapper.readValue(ERROR_JSON, TourApiDetailImageResponse.class);

        assertThat(response.isError()).isTrue();
        assertThat(response.resultCode()).isEqualTo("22");
    }

    @Test
    @DisplayName("축제 항목의 신분류 코드를 읽는다")
    void festivalLclsCodes() throws Exception {
        String json = """
                {"response":{"header":{"resultCode":"0000","resultMsg":"OK"},
                "body":{"numOfRows":1,"pageNo":1,"totalCount":1,"items":{"item":[
                {"contentid":"1","contenttypeid":"15","title":"축제","lclsSystm1":"EV","lclsSystm2":"EV01"}
                ]}}}}
                """;

        TourApiFestivalResponse response = objectMapper.readValue(json, TourApiFestivalResponse.class);

        TourApiFestivalResponse.Item item = response.festivals().get(0);
        assertThat(item.lclsSystm1()).isEqualTo("EV");
        assertThat(item.lclsSystm2()).isEqualTo("EV01");
    }
}
