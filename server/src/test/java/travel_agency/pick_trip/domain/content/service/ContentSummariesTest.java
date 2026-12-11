package travel_agency.pick_trip.domain.content.service;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import travel_agency.pick_trip.domain.content.dto.response.ContentSummaryResponse;
import travel_agency.pick_trip.domain.content.entity.ContentCategory;
import travel_agency.pick_trip.domain.content.entity.TravelContent;
import travel_agency.pick_trip.domain.region.Region;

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
