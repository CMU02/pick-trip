package travel_agency.pick_trip.domain.dami.ui;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.Set;
import org.junit.jupiter.api.Test;
import travel_agency.pick_trip.domain.content.entity.FamilyTag;
import travel_agency.pick_trip.domain.content.entity.IndoorOutdoor;
import travel_agency.pick_trip.domain.content.entity.WalkingLevel;
import travel_agency.pick_trip.domain.content.service.ContentTraits;

class DamiCompareFactsTest {

    @Test
    void of_ordersByPriorityAndCapsAtThree() {
        ContentTraits traits = new ContentTraits(
                WalkingLevel.EASY,
                IndoorOutdoor.OUTDOOR,
                Set.of(FamilyTag.PARKING, FamilyTag.STROLLER_OK, FamilyTag.KID_FRIENDLY));

        assertThat(DamiCompareFacts.of("월요일", traits))
                .containsExactly("주차 가능", "유모차 가능", "걷기 쉬움");
    }

    @Test
    void of_restDateStripsHtmlAndTruncates() {
        assertThat(DamiCompareFacts.of("매주 월요일<br>설날 당일 및 추석 당일 휴관입니다", null))
                .containsExactly("휴무: 매주 월요일 설날 당일 및 추석 당일…");
    }

    @Test
    void of_nullInputs_empty() {
        assertThat(DamiCompareFacts.of(null, null)).isEmpty();
    }
}
