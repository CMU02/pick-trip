package travel_agency.pick_trip.domain.content.service;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import travel_agency.pick_trip.domain.content.dto.response.ContentSummaryResponse;
import travel_agency.pick_trip.domain.content.entity.ContentCategory;
import travel_agency.pick_trip.domain.content.entity.TravelContent;
import travel_agency.pick_trip.domain.region.Region;
import tools.jackson.databind.json.JsonMapper;

class ContentSummariesTest {

    private static TravelContent.TravelContentBuilder full() {
        return TravelContent.builder()
                .sourceContentId("126508")
                .contentTypeId("12")
                .title("쌍계사")
                .region(Region.HADONG)
                .category(ContentCategory.FOOD)
                .summary("요약")
                .address("경남 하동군")
                .latitude(35.1)
                .longitude(127.6)
                .firstImage("http://img");
    }

    @Test
    void fullRow_mapsAllFields() {
        ContentSummaryResponse r = ContentSummaries.fromEntity(full().build()).orElseThrow();

        assertThat(r.contentId()).isEqualTo("126508");
        assertThat(r.title()).isEqualTo("쌍계사");
        assertThat(r.contentTypeId()).isEqualTo(12);
        assertThat(r.region()).isEqualTo("HADONG");
        assertThat(r.latitude()).isEqualTo(35.1);
        assertThat(r.longitude()).isEqualTo(127.6);
        assertThat(r.indoor()).isEqualTo(ContentCategory.FOOD.isIndoor());
        assertThat(r.visitorStats()).isNull();
        // 관광지(12)의 기본 체류 시간. 일정 생성(StayDurationPolicy)과 같은 규칙이다.
        assertThat(r.defaultStayMinutes()).isEqualTo(120);
    }

    @Test
    void defaultStayMinutes_followsContentType_andSurvivesVisitorStats() {
        ContentSummaryResponse food = ContentSummaries.fromEntity(full().contentTypeId("39").build()).orElseThrow();
        ContentSummaryResponse unknown = ContentSummaries.fromEntity(full().contentTypeId("99").build()).orElseThrow();

        assertThat(food.defaultStayMinutes()).isEqualTo(60);
        assertThat(unknown.defaultStayMinutes()).isEqualTo(90);
        assertThat(food.withVisitorStats(null).defaultStayMinutes()).isEqualTo(60);
    }

    @Test
    void everydayStore_isWrittenToJson() {
        ContentSummaryResponse store =
                ContentSummaries.fromEntity(full().sourceContentId("2930638").build()).orElseThrow();
        ContentSummaryResponse place = ContentSummaries.fromEntity(full().build()).orElseThrow();
        JsonMapper mapper = JsonMapper.builder().build();

        assertThat(mapper.writeValueAsString(store)).contains("\"everydayStore\":true");
        assertThat(mapper.writeValueAsString(place)).contains("\"everydayStore\":false");
    }

    @Test
    void nullCoordinates_isEmpty() {
        assertThat(ContentSummaries.fromEntity(full().latitude(null).build())).isEmpty();
        assertThat(ContentSummaries.fromEntity(full().longitude(null).build())).isEmpty();
    }

    @Test
    void nullCategory_isEmpty() {
        assertThat(ContentSummaries.fromEntity(full().category(null).build())).isEmpty();
    }

    @Test
    void nonNumericContentTypeId_isEmpty() {
        assertThat(ContentSummaries.fromEntity(full().contentTypeId("abc").build())).isEmpty();
        assertThat(ContentSummaries.fromEntity(full().contentTypeId(null).build())).isEmpty();
    }
}
