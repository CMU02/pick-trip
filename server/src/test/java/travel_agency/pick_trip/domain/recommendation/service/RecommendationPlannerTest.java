package travel_agency.pick_trip.domain.recommendation.service;

import static org.assertj.core.api.Assertions.assertThat;
import static travel_agency.pick_trip.domain.basket.entity.TravelCondition.*;
import static travel_agency.pick_trip.domain.content.entity.ContentCategory.*;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.IntStream;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import travel_agency.pick_trip.domain.basket.entity.Priority;
import travel_agency.pick_trip.domain.basket.entity.TravelCondition;
import travel_agency.pick_trip.domain.content.dto.response.ContentSummaryResponse;
import travel_agency.pick_trip.domain.content.entity.ContentCategory;
import travel_agency.pick_trip.domain.content.entity.FamilyTag;
import travel_agency.pick_trip.domain.content.entity.IndoorOutdoor;
import travel_agency.pick_trip.domain.content.entity.WalkingLevel;
import travel_agency.pick_trip.domain.content.service.ContentTraits;
import travel_agency.pick_trip.domain.recommendation.dto.response.RecommendedItem;

class RecommendationPlannerTest {

    private final RecommendationPlanner planner = new RecommendationPlanner();

    private static ContentSummaryResponse c(String id, ContentCategory category) {
        return new ContentSummaryResponse(id, "t" + id, 12, "addr", null, 0, 0, category, null,
                category.isIndoor(), "하동", null);
    }

    private static RecommendationCriteria crit(int duration, Set<TravelCondition> conditions) {
        return new RecommendationCriteria(duration, conditions, null, null, null);
    }

    private static List<String> ids(List<RecommendedItem> items) {
        return items.stream().map(i -> i.content().contentId()).toList();
    }

    @Test
    void defaultSize_byDuration() {
        assertThat(RecommendationPlanner.defaultSize(1)).isEqualTo(5);
        assertThat(RecommendationPlanner.defaultSize(2)).isEqualTo(8);
        assertThat(RecommendationPlanner.defaultSize(3)).isEqualTo(12);
        assertThat(RecommendationPlanner.defaultSize(4)).isEqualTo(16);
    }

    @Test
    void excludesFestivalAndExcludedIds() {
        var criteria = new RecommendationCriteria(2, null, Set.of("2"), null, null);
        var result = planner.plan(List.of(c("1", NATURE), c("2", NATURE), c("3", FESTIVAL), c("4", NATURE), c("1", NATURE)),
                Map.of(), criteria);
        assertThat(ids(result)).containsExactly("1", "4");
    }

    @Test
    void fewerCandidatesThanTarget_returnsAll() {
        var result = planner.plan(List.of(c("1", NATURE), c("2", FOOD), c("3", CULTURE)), Map.of(), crit(2, Set.of()));
        assertThat(result).hasSize(3);
    }

    @Test
    void natureStyle_ranksNatureFirst() {
        var result = planner.plan(List.of(c("1", CULTURE), c("2", ATTRACTION), c("3", NATURE)), Map.of(),
                crit(1, Set.of(NATURE_FOCUSED)));
        assertThat(result.get(0).content().category()).isEqualTo(NATURE);
        assertThat(result.get(0).reason()).isEqualTo("자연 위주 여행에 맞는 곳이에요");
    }

    @Test
    void lessWalking_easyBeatsHard() {
        var traits = Map.of(
                "A", new ContentTraits(WalkingLevel.HARD, null, null),
                "B", new ContentTraits(WalkingLevel.EASY, null, null));
        var result = planner.plan(List.of(c("A", NATURE), c("B", NATURE)), traits, crit(1, Set.of(LESS_WALKING)));
        assertThat(ids(result)).containsExactly("B", "A");
        assertThat(result.get(0).reason()).isEqualTo("많이 걷지 않아도 되는 곳이에요");
    }

    @Test
    void withChild_kidFriendlyFirst() {
        var traits = Map.of("B", new ContentTraits(null, null, Set.of(FamilyTag.KID_FRIENDLY)));
        var result = planner.plan(List.of(c("A", NATURE), c("B", NATURE)), traits, crit(1, Set.of(WITH_CHILD)));
        assertThat(ids(result).get(0)).isEqualTo("B");
        assertThat(result.get(0).reason()).isEqualTo("아이와 함께 가기 좋은 곳이에요");
    }

    @Test
    void withParents_hardPenalized() {
        var traits = Map.of("A", new ContentTraits(WalkingLevel.HARD, null, null));
        var result = planner.plan(List.of(c("A", NATURE), c("B", NATURE)), traits, crit(1, Set.of(WITH_PARENTS)));
        assertThat(ids(result)).containsExactly("B", "A");
    }

    @ParameterizedTest
    @EnumSource(value = TravelCondition.class, names = {"WITH_CHILD", "WHOLE_FAMILY"})
    @DisplayName("아이 동반과 가족 전체도 걷기 어려운 곳을 뒤로 보낸다.")
    void childAndFamily_hardPenalized(TravelCondition condition) {
        var traits = Map.of("A", new ContentTraits(WalkingLevel.HARD, null, null));
        var result = planner.plan(List.of(c("A", NATURE), c("B", NATURE)), traits, crit(1, Set.of(condition)));
        assertThat(ids(result)).containsExactly("B", "A");
    }

    @ParameterizedTest
    @EnumSource(value = TravelCondition.class, names = {"WITH_CHILD", "WHOLE_FAMILY"})
    @DisplayName("태그가 있어도 걷기 어려우면 아이·가족에게 좋다는 이유를 붙이지 않는다.")
    void childAndFamily_hardNeverGetsFriendlyReason(TravelCondition condition) {
        // 수집 전에 저장된 값이나 보정으로 HARD에 태그가 함께 남을 수 있다.
        var traits = Map.of("A", new ContentTraits(WalkingLevel.HARD, null,
                Set.of(FamilyTag.KID_FRIENDLY, FamilyTag.STROLLER_OK, FamilyTag.PARKING)));
        var result = planner.plan(List.of(c("A", NATURE)), traits, crit(1, Set.of(condition)));
        assertThat(result.get(0).reason()).isEqualTo("이 지역에서 둘러보기 좋은 곳이에요");
    }

    @Test
    void missingTraits_scoreZero() {
        var result = planner.plan(List.of(c("1", NATURE), c("2", NATURE), c("3", NATURE)), Map.of(),
                crit(1, Set.of(LESS_WALKING, WITH_CHILD, WITH_PARENTS, WHOLE_FAMILY)));
        assertThat(ids(result)).containsExactly("1", "2", "3");
        assertThat(result.get(0).reason()).isEqualTo("이 지역에서 둘러보기 좋은 곳이에요");
    }

    @Test
    void indoorAlternative_usesTraitThenCategoryFallback() {
        var traits = Map.of("N", new ContentTraits(null, IndoorOutdoor.INDOOR, null));
        var result = planner.plan(List.of(c("X", ATTRACTION), c("N", NATURE), c("C", CULTURE)), traits,
                crit(1, Set.of(INDOOR_ALTERNATIVE)));
        assertThat(ids(result).subList(0, 2)).containsExactlyInAnyOrder("N", "C");
        assertThat(result.get(0).reason()).isEqualTo("날씨와 상관없이 갈 수 있는 실내 장소예요");
    }

    @Test
    void foodQuota_atLeastDurationAndAtMostTwice() {
        // 비FOOD가 스타일 가점으로 앞서므로 할당량 단계가 없으면 FOOD가 0개가 된다.
        List<ContentSummaryResponse> cs = new ArrayList<>();
        IntStream.range(0, 10).forEach(i -> cs.add(c("o" + i, NATURE)));
        IntStream.range(0, 6).forEach(i -> cs.add(c("f" + i, FOOD)));
        long food = planner.plan(cs, Map.of(), crit(2, Set.of(NATURE_FOCUSED))).stream()
                .filter(i -> i.content().category() == FOOD).count();
        assertThat(food).isBetween(2L, 4L);
    }

    @Test
    void indoorQuota_cultureIncludedEvenWhenOutscored() {
        // 목표 8, indoorMin 2. NATURE(3점)가 CULTURE(2점)보다 앞서도 CULTURE가 2개 들어와야 한다.
        List<ContentSummaryResponse> cs = new ArrayList<>();
        IntStream.range(0, 10).forEach(i -> cs.add(c("n" + i, NATURE)));
        IntStream.range(0, 4).forEach(i -> cs.add(c("c" + i, CULTURE)));
        var result = planner.plan(cs, Map.of(), crit(2, Set.of(INDOOR_ALTERNATIVE, NATURE_FOCUSED)));
        assertThat(result).hasSize(8);
        assertThat(result.stream().filter(i -> i.content().category() == CULTURE).count()).isEqualTo(2);
    }

    @Test
    void priorityByRank() {
        var cs = IntStream.range(0, 6).mapToObj(i -> c("n" + i, NATURE)).toList();
        var result = planner.plan(cs, Map.of(), new RecommendationCriteria(2, null, null, 6, null));
        assertThat(result).extracting(RecommendedItem::priority).containsExactly(
                Priority.MUST_VISIT, Priority.MUST_VISIT, Priority.PREFERRED, Priority.PREFERRED,
                Priority.OPTIONAL, Priority.OPTIONAL);
    }

    @Test
    void categoryFilter_returnsOnlyThatCategory() {
        var criteria = new RecommendationCriteria(1, null, null, null, FOOD);
        var result = planner.plan(List.of(c("1", NATURE), c("2", FOOD), c("3", FOOD)), Map.of(), criteria);
        assertThat(ids(result)).containsExactly("2", "3");
    }

    @Test
    void categoryFilter_noMatch_returnsEmpty() {
        var criteria = new RecommendationCriteria(1, null, null, null, CULTURE);
        assertThat(planner.plan(List.of(c("1", NATURE)), Map.of(), criteria)).isEmpty();
    }

    @Test
    void smallSize_neverExceedsTarget() {
        var cs = List.of(c("1", FOOD), c("2", CULTURE), c("3", NATURE));
        var result = planner.plan(cs, new HashMap<>(), new RecommendationCriteria(3, Set.of(INDOOR_ALTERNATIVE), null, 1, null));
        assertThat(result).hasSize(1);
    }

    @Test
    void targetCappedAt50() {
        var cs = IntStream.range(0, 80).mapToObj(i -> c("n" + i, NATURE)).toList();
        assertThat(planner.plan(cs, Map.of(), crit(31, Set.of()))).hasSize(50);
    }
}
