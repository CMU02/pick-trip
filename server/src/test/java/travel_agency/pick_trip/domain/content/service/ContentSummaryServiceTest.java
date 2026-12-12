package travel_agency.pick_trip.domain.content.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.BDDMockito.given;

import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import travel_agency.pick_trip.domain.content.dto.response.ContentSummaryResponse;
import travel_agency.pick_trip.domain.content.entity.ContentCategory;
import travel_agency.pick_trip.domain.content.entity.TravelContent;
import travel_agency.pick_trip.domain.content.repository.TravelContentRepository;
import travel_agency.pick_trip.domain.region.Region;

@ExtendWith(MockitoExtension.class)
class ContentSummaryServiceTest {

    @Mock private TravelContentRepository travelContentRepository;
    @InjectMocks private ContentSummaryService service;

    private static TravelContent row(String id, Double lat) {
        return TravelContent.builder()
                .sourceContentId(id).contentTypeId("12").title("t" + id)
                .region(Region.HADONG).category(ContentCategory.FOOD)
                .latitude(lat).longitude(127.6).build();
    }

    @Test
    void findSummaries_keepsRequestOrder_andSkipsUnknown() {
        List<String> ids = List.of("b", "x", "a");
        given(travelContentRepository.findAllById(ids)).willReturn(List.of(row("a", 35.1), row("b", 35.2)));

        List<ContentSummaryResponse> result = service.findSummaries(ids);

        assertThat(result).extracting(ContentSummaryResponse::contentId).containsExactly("b", "a");
    }

    @Test
    void findSummaries_skipsRowsWithoutCoordinates() {
        List<String> ids = List.of("a", "b");
        given(travelContentRepository.findAllById(ids)).willReturn(List.of(row("a", null), row("b", 35.2)));

        assertThat(service.findSummaries(ids)).extracting(ContentSummaryResponse::contentId).containsExactly("b");
    }

    @Test
    void findSummaries_dedupesRepeatedIds() {
        List<String> ids = List.of("a", "a");
        given(travelContentRepository.findAllById(ids)).willReturn(List.of(row("a", 35.1)));

        assertThat(service.findSummaries(ids)).extracting(ContentSummaryResponse::contentId).containsExactly("a");
    }
}
