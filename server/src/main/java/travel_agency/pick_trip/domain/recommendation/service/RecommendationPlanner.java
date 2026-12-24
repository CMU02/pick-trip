package travel_agency.pick_trip.domain.recommendation.service;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.stereotype.Component;
import travel_agency.pick_trip.domain.basket.entity.Priority;
import travel_agency.pick_trip.domain.basket.entity.TravelCondition;
import travel_agency.pick_trip.domain.content.dto.response.ContentSummaryResponse;
import travel_agency.pick_trip.domain.content.entity.ContentCategory;
import travel_agency.pick_trip.domain.content.entity.FamilyTag;
import travel_agency.pick_trip.domain.content.entity.IndoorOutdoor;
import travel_agency.pick_trip.domain.content.entity.WalkingLevel;
import travel_agency.pick_trip.domain.content.service.ContentTraits;
import travel_agency.pick_trip.domain.recommendation.dto.response.RecommendedItem;

/** 후보 카드와 검수 특성, 조건으로 추천 항목을 고르는 상태 없는 규칙. */
@Component
public class RecommendationPlanner {

    private static final int MAX_TARGET = 50;

    private static final Map<TravelCondition, ContentCategory> STYLE_MATCH = Map.of(
            TravelCondition.NATURE_FOCUSED, ContentCategory.NATURE,
            TravelCondition.EXPERIENCE_FOCUSED, ContentCategory.EXPERIENCE,
            TravelCondition.FOOD_FOCUSED, ContentCategory.FOOD);

    private record Scored(ContentSummaryResponse content, int score, String reason) {
    }

    public List<RecommendedItem> plan(List<ContentSummaryResponse> candidates, Map<String, ContentTraits> traits,
                                      RecommendationCriteria criteria) {
        int target = Math.min(MAX_TARGET, criteria.size() != null ? criteria.size() : defaultSize(criteria.duration()));
        Set<String> seen = new HashSet<>(criteria.excludeContentIds());

        // 정렬이 안정적이라 동점은 입력 순서를 유지한다.
        List<Scored> sorted = candidates.stream()
                .filter(c -> c.category() != ContentCategory.FESTIVAL)
                .filter(c -> criteria.category() == null || c.category() == criteria.category())
                .filter(c -> seen.add(c.contentId()))
                .map(c -> score(c, traits.get(c.contentId()), criteria.conditions()))
                .sorted(Comparator.comparingInt(Scored::score).reversed())
                .toList();

        List<Scored> picked = criteria.category() != null
                ? sorted.subList(0, Math.min(target, sorted.size()))
                : pickWithQuota(sorted, criteria, target);
        return toItems(picked);
    }

    static int defaultSize(int duration) {
        return switch (duration) {
            case 1 -> 5;
            case 2 -> 8;
            case 3 -> 12;
            default -> duration * 4;
        };
    }

    private List<Scored> pickWithQuota(List<Scored> sorted, RecommendationCriteria criteria, int target) {
        int duration = criteria.duration();
        int foodMin = Math.min(duration, target / 3);
        int indoorMin = Math.min(duration, target / 3);
        int foodMax = Math.max(foodMin, Math.min(duration * 2, (target + 1) / 2));

        Set<Scored> picked = new HashSet<>();
        int food = 0;
        for (Scored s : sorted) {
            if (food >= foodMin) break;
            if (s.content().category() == ContentCategory.FOOD) {
                picked.add(s);
                food++;
            }
        }
        if (criteria.conditions().contains(TravelCondition.INDOOR_ALTERNATIVE)) {
            int indoor = 0;
            for (Scored s : sorted) {
                if (indoor >= indoorMin) break;
                if (s.content().category() == ContentCategory.CULTURE) {
                    picked.add(s);
                    indoor++;
                }
            }
        }
        for (Scored s : sorted) {
            if (picked.size() >= target) break;
            if (picked.contains(s)) continue;
            if (s.content().category() == ContentCategory.FOOD) {
                if (food >= foodMax) continue;
                food++;
            }
            picked.add(s);
        }
        return sorted.stream().filter(picked::contains).toList();
    }

    private List<RecommendedItem> toItems(List<Scored> picked) {
        int n = picked.size();
        int must = (n + 2) / 3;
        int preferred = (2 * n + 2) / 3;
        List<RecommendedItem> items = new ArrayList<>(n);
        for (int i = 0; i < n; i++) {
            Priority priority = i < must ? Priority.MUST_VISIT : i < preferred ? Priority.PREFERRED : Priority.OPTIONAL;
            items.add(new RecommendedItem(picked.get(i).content(), priority, picked.get(i).reason()));
        }
        return items;
    }

    private Scored score(ContentSummaryResponse c, ContentTraits t, Set<TravelCondition> conds) {
        int total = 0;
        String reason = null;

        // 이유는 가점 규칙을 나열 순서대로 보고 처음 양수를 준 규칙의 문구를 쓴다.
        int style = 0;
        String styleLabel = null;
        for (TravelCondition cond : TravelCondition.values()) {
            if (conds.contains(cond) && STYLE_MATCH.get(cond) == c.category()) {
                style = 3;
                styleLabel = cond.getLabel();
                break;
            }
        }
        total += style;
        if (style > 0) reason = styleLabel + " 여행에 맞는 곳이에요";

        boolean hard = t != null && t.walkingLevel() == WalkingLevel.HARD;
        boolean easy = t != null && t.walkingLevel() == WalkingLevel.EASY;
        Set<FamilyTag> tags = t == null ? Set.of() : t.familyTags();

        int child = conds.contains(TravelCondition.WITH_CHILD)
                ? (tags.contains(FamilyTag.STROLLER_OK) || tags.contains(FamilyTag.KID_FRIENDLY) ? 2 : 0) - (hard ? 2 : 0)
                : 0;
        int parents = conds.contains(TravelCondition.WITH_PARENTS)
                ? (tags.contains(FamilyTag.SENIOR_FRIENDLY) || tags.contains(FamilyTag.PARKING) ? 2 : 0) - (hard ? 2 : 0)
                : 0;
        int family = conds.contains(TravelCondition.WHOLE_FAMILY)
                ? (tags.contains(FamilyTag.KID_FRIENDLY) || tags.contains(FamilyTag.PARKING) ? 2 : 0) - (hard ? 2 : 0)
                : 0;
        int walking = conds.contains(TravelCondition.LESS_WALKING) ? (easy ? 2 : 0) - (hard ? 2 : 0) : 0;
        int indoor = 0;
        if (conds.contains(TravelCondition.INDOOR_ALTERNATIVE)) {
            boolean byTrait = t != null && t.indoorOutdoor() != null;
            boolean isIndoor = byTrait
                    ? t.indoorOutdoor() == IndoorOutdoor.INDOOR
                    : c.category().isIndoor() && c.category() != ContentCategory.FOOD;
            indoor = isIndoor ? 2 : 0;
        }
        total += child + parents + family + walking + indoor;

        if (reason == null) {
            if (child > 0) reason = "아이와 함께 가기 좋은 곳이에요";
            else if (parents > 0) reason = "부모님과 함께 가기 편한 곳이에요";
            else if (family > 0) reason = "가족이 함께 둘러보기 좋은 곳이에요";
            else if (walking > 0) reason = "많이 걷지 않아도 되는 곳이에요";
            else if (indoor > 0) reason = "날씨와 상관없이 갈 수 있는 실내 장소예요";
            else if (c.category() == ContentCategory.FOOD) reason = "여행 중 식사 장소로 담았어요";
            else reason = "이 지역에서 둘러보기 좋은 곳이에요";
        }
        return new Scored(c, total, reason);
    }
}
