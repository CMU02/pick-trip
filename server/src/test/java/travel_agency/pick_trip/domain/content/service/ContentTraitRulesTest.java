package travel_agency.pick_trip.domain.content.service;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.Set;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.NullAndEmptySource;
import travel_agency.pick_trip.domain.content.entity.FamilyTag;
import travel_agency.pick_trip.domain.content.entity.IndoorOutdoor;
import travel_agency.pick_trip.domain.content.entity.WalkingLevel;

class ContentTraitRulesTest {

    @Test
    @DisplayName("음식점은 실내이고 걷기 쉬우며 태그가 없다.")
    void restaurantIsIndoorEasy() {
        // when
        ContentTraits traits = ContentTraitRules.compute("39", "맛집", null, null, null, null);

        // then
        assertThat(traits.indoorOutdoor()).isEqualTo(IndoorOutdoor.INDOOR);
        assertThat(traits.walkingLevel()).isEqualTo(WalkingLevel.EASY);
        assertThat(traits.familyTags()).isEmpty();
    }

    @Test
    @DisplayName("박물관 분류코드(VE07)는 실내이다.")
    void museumByLclsIsIndoor() {
        // when
        ContentTraits traits = ContentTraitRules.compute("12", "박물관", "VE", "VE07", null, null);

        // then
        assertThat(traits.indoorOutdoor()).isEqualTo(IndoorOutdoor.INDOOR);
    }

    @Test
    @DisplayName("자연 관광지는 야외이고 보통 걷기이다.")
    void natureIsOutdoorModerate() {
        // when
        ContentTraits traits = ContentTraitRules.compute("12", "회룡포", "NA", "NA05", null, null);

        // then
        assertThat(traits.indoorOutdoor()).isEqualTo(IndoorOutdoor.OUTDOOR);
        assertThat(traits.walkingLevel()).isEqualTo(WalkingLevel.MODERATE);
    }

    @ParameterizedTest
    @CsvSource({"소백산(국립공원)", "쌍계사 불일폭포", "충주 산성길", "화개 계곡"})
    @DisplayName("산·폭포 등 키워드가 제목에 있으면 걷기 어려움이다.")
    void mountainTitleIsHard(String title) {
        // when
        ContentTraits traits = ContentTraitRules.compute("12", title, "NA", null, null, null);

        // then
        assertThat(traits.walkingLevel()).isEqualTo(WalkingLevel.HARD);
    }

    @ParameterizedTest
    @CsvSource({
            "[하동 박경리 토지길 1코스] 섬진강 평사리공원~화개장터",
            "[하동 박경리 토지길 2코스] 십리벚꽃길~국사암",
            "소백산 자락길",
            "남파랑길 47코스",
            "토지길 제1코스",
            "박경리 토지길(1코스)"
    })
    @DisplayName("코스로 나뉜 긴 도보길과 자락길은 걷기 어려움이다.")
    void longWalkingCourseIsHard(String title) {
        // when
        ContentTraits traits = ContentTraitRules.compute("28", title, "EX", null, null, null);

        // then
        assertThat(traits.walkingLevel()).isEqualTo(WalkingLevel.HARD);
    }

    @ParameterizedTest
    @CsvSource({"하동 천년차밭길", "십리벚꽃길", "정동원길", "벽화길", "카페거리", "시티투어 1코스",
            "벚꽃길 드라이브 코스", "청암 하동호 산중호수길", "소백산하늘자락공원"})
    @DisplayName("이름에 길이나 코스가 들어갔다는 이유만으로 걷기 어려움이 되지 않는다.")
    void roadOrCourseNameAloneIsNotHard(String title) {
        // when
        ContentTraits traits = ContentTraitRules.compute("12", title, null, null, null, null);

        // then
        assertThat(traits.walkingLevel()).isEqualTo(WalkingLevel.MODERATE);
    }

    @Test
    @DisplayName("축제는 야외이고, 제목이 산으로 끝나지 않으면 어려움이 아니다.")
    void festivalIsOutdoor() {
        // when
        ContentTraits traits = ContentTraitRules.compute("15", "산수유축제", null, null, null, null);

        // then
        assertThat(traits.indoorOutdoor()).isEqualTo(IndoorOutdoor.OUTDOOR);
        assertThat(traits.walkingLevel()).isEqualTo(WalkingLevel.MODERATE);
    }

    @Test
    @DisplayName("음식점 타입은 산 키워드보다 우선해 걷기 쉬움이다.")
    void foodTypeBeatsHardKeyword() {
        // when
        ContentTraits traits = ContentTraitRules.compute("39", "지리산", null, null, null, null);

        // then
        assertThat(traits.walkingLevel()).isEqualTo(WalkingLevel.EASY);
    }

    @Test
    @DisplayName("테마공원은 혼합이고 아이 동반에 좋다.")
    void themeParkIsMixedKidFriendly() {
        // when
        ContentTraits traits = ContentTraitRules.compute("12", "테마파크", "VE", "VE02", null, null);

        // then
        assertThat(traits.indoorOutdoor()).isEqualTo(IndoorOutdoor.MIXED);
        assertThat(traits.familyTags()).containsExactly(FamilyTag.KID_FRIENDLY);
    }

    @Test
    @DisplayName("유모차 대여와 주차가 가능하면 해당 태그가 붙는다.")
    void strollerAndParkingTags() {
        // when
        ContentTraits traits = ContentTraitRules.compute("12", "공원", null, null, "가능", "주차 가능");

        // then
        assertThat(traits.familyTags()).containsExactlyInAnyOrder(FamilyTag.STROLLER_OK, FamilyTag.PARKING);
    }

    @ParameterizedTest
    @CsvSource({"가능,true", "있음,true", "불가,false", "불가능,false", "없음,false", "가능(유료),true", "문의,false"})
    @DisplayName("가능 여부 문구를 판정한다.")
    void isAvailableByText(String text, boolean expected) {
        assertThat(ContentTraitRules.isAvailable(text)).isEqualTo(expected);
    }

    @ParameterizedTest
    @NullAndEmptySource
    @DisplayName("null이나 빈 문구는 불가로 본다.")
    void isAvailableFalseWhenBlank(String text) {
        assertThat(ContentTraitRules.isAvailable(text)).isFalse();
    }

    @Test
    @DisplayName("걷기 쉽고 주차가 있으면 어르신 태그를 더한다.")
    void withWalkingLevelAddsSeniorTagWhenEasyAndParking() {
        assertThat(ContentTraitRules.withWalkingLevel(WalkingLevel.EASY, Set.of(FamilyTag.PARKING)))
                .containsExactlyInAnyOrder(FamilyTag.PARKING, FamilyTag.SENIOR_FRIENDLY);
    }

    @Test
    @DisplayName("걷기 어렵거나 주차가 없으면 어르신 태그를 더하지 않는다.")
    void withWalkingLevelSkipsSeniorTagWhenHardOrNoParking() {
        assertThat(ContentTraitRules.withWalkingLevel(WalkingLevel.HARD, Set.of(FamilyTag.PARKING)))
                .containsExactly(FamilyTag.PARKING);
        assertThat(ContentTraitRules.withWalkingLevel(WalkingLevel.EASY, Set.of())).isEmpty();
    }

    @Test
    @DisplayName("걷기 어려우면 아이 동반 태그를 빼고, 아니면 유지한다.")
    void withWalkingLevelDropsKidTagWhenHard() {
        assertThat(ContentTraitRules.withWalkingLevel(WalkingLevel.HARD,
                Set.of(FamilyTag.KID_FRIENDLY, FamilyTag.PARKING))).containsExactly(FamilyTag.PARKING);
        assertThat(ContentTraitRules.withWalkingLevel(WalkingLevel.MODERATE, Set.of(FamilyTag.KID_FRIENDLY)))
                .containsExactly(FamilyTag.KID_FRIENDLY);
    }
}
