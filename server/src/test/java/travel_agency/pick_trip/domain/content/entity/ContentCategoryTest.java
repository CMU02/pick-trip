package travel_agency.pick_trip.domain.content.entity;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

@DisplayName("ContentCategory")
class ContentCategoryTest {

    @Test
    @DisplayName("신분류 코드와 콘텐츠 타입이 모두 없으면 ATTRACTION으로 대체한다")
    void resolveWithoutAnyCode() {
        assertThat(ContentCategory.resolve(null, null, null)).isEqualTo(ContentCategory.ATTRACTION);
    }
}
