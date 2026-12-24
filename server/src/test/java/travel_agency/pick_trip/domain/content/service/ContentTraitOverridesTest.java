package travel_agency.pick_trip.domain.content.service;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import travel_agency.pick_trip.domain.content.entity.FamilyTag;
import travel_agency.pick_trip.domain.content.entity.IndoorOutdoor;
import travel_agency.pick_trip.domain.content.entity.WalkingLevel;

class ContentTraitOverridesTest {

    private static final String HEADER = "contentId,walkingLevel,indoorOutdoor,familyTags,note";

    private ContentTraitOverrides load(String... rows) {
        return ContentTraitOverrides.fromLines(
                java.util.stream.Stream.concat(java.util.stream.Stream.of(HEADER), java.util.Arrays.stream(rows)).toList());
    }

    @Test
    @DisplayName("모든 칸이 채워진 행을 읽는다.")
    void parsesFullRow() {
        // given
        ContentTraitOverrides overrides = load("126508,HARD,OUTDOOR,PARKING;KID_FRIENDLY,계단 많음");

        // when
        ContentTraitOverrides.Override result = overrides.find("126508").orElseThrow();

        // then
        assertThat(result.walkingLevel()).isEqualTo(WalkingLevel.HARD);
        assertThat(result.indoorOutdoor()).isEqualTo(IndoorOutdoor.OUTDOOR);
        assertThat(result.familyTags()).isEqualTo(Set.of(FamilyTag.PARKING, FamilyTag.KID_FRIENDLY));
    }

    @Test
    @DisplayName("빈 칸은 규칙 값을 쓰도록 null로 읽는다.")
    void blankCellsMeanUseRule() {
        // given
        ContentTraitOverrides overrides = load("1,,INDOOR,,");

        // when
        ContentTraitOverrides.Override result = overrides.find("1").orElseThrow();

        // then
        assertThat(result.walkingLevel()).isNull();
        assertThat(result.indoorOutdoor()).isEqualTo(IndoorOutdoor.INDOOR);
        assertThat(result.familyTags()).isNull();
    }

    @Test
    @DisplayName("familyTags가 -이면 빈 Set으로 읽는다.")
    void dashClearsTags() {
        // given
        ContentTraitOverrides overrides = load("1,,,-,");

        // when
        ContentTraitOverrides.Override result = overrides.find("1").orElseThrow();

        // then
        assertThat(result.familyTags()).isNotNull().isEmpty();
    }

    @Test
    @DisplayName("enum 이름이 틀린 행은 건너뛰고 다른 행은 읽는다.")
    void skipsRowWithUnknownEnum() {
        // given
        ContentTraitOverrides overrides = load("1,VERY_HARD,,,", "2,EASY,,,");

        // when & then
        assertThat(overrides.find("1")).isEmpty();
        assertThat(overrides.find("2")).isPresent();
    }

    @Test
    @DisplayName("메모에 쉼표가 있어도 앞 4칸만 읽는다.")
    void noteMayContainCommas() {
        // given
        ContentTraitOverrides overrides = load("1,EASY,,,a,b,c");

        // when
        ContentTraitOverrides.Override result = overrides.find("1").orElseThrow();

        // then
        assertThat(result.walkingLevel()).isEqualTo(WalkingLevel.EASY);
    }

    @Test
    @DisplayName("빈 줄과 주석 줄은 무시한다.")
    void ignoresBlankAndCommentLines() {
        // given
        ContentTraitOverrides overrides = load("", "# 주석", "1,EASY,,,");

        // when & then
        assertThat(overrides.find("1")).isPresent();
    }

    @Test
    @DisplayName("기본 리소스에서 산길로 올라가는 장소를 걷기 어려움으로 읽는다.")
    void defaultResourceMarksMountainPlacesHard() {
        // when
        ContentTraitOverrides overrides = new ContentTraitOverrides();

        // then
        assertThat(List.of("2589653", "2788023")).allSatisfy(id ->
                assertThat(overrides.find(id).orElseThrow().walkingLevel()).isEqualTo(WalkingLevel.HARD));
        assertThat(overrides.find("x")).isEmpty();
    }
}
