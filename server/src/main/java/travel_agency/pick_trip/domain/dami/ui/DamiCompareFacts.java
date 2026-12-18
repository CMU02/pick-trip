package travel_agency.pick_trip.domain.dami.ui;

import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.regex.Pattern;
import travel_agency.pick_trip.domain.content.entity.FamilyTag;
import travel_agency.pick_trip.domain.content.entity.IndoorOutdoor;
import travel_agency.pick_trip.domain.content.entity.WalkingLevel;
import travel_agency.pick_trip.domain.content.service.ContentTraits;

/**
 * 두곳비교({@code PlaceCompare})의 비교 줄을 만든다.
 * 모델이 아니라 검수 특성과 휴무일 데이터에서 나온 사실만 정해진 순서로 최대 3줄 담는다.
 */
public final class DamiCompareFacts {

    private static final int MAX_FACTS = 3;
    private static final int MAX_REST_DATE_LENGTH = 20;
    private static final Pattern HTML_TAG = Pattern.compile("<[^>]*>");
    private static final Pattern WHITESPACE = Pattern.compile("\\s+");

    private DamiCompareFacts() {
    }

    public static List<String> of(String restDate, ContentTraits traits) {
        List<String> candidates = new ArrayList<>();
        Set<FamilyTag> tags = traits == null ? Set.of() : traits.familyTags();
        WalkingLevel walking = traits == null ? null : traits.walkingLevel();
        IndoorOutdoor indoor = traits == null ? null : traits.indoorOutdoor();

        if (tags.contains(FamilyTag.PARKING)) {
            candidates.add("주차 가능");
        }
        if (tags.contains(FamilyTag.STROLLER_OK)) {
            candidates.add("유모차 가능");
        }
        if (walking != null) {
            candidates.add(walkingText(walking));
        }
        if (indoor != null) {
            candidates.add(indoorText(indoor));
        }
        if (tags.contains(FamilyTag.KID_FRIENDLY)) {
            candidates.add("아이와 가기 좋음");
        }
        if (tags.contains(FamilyTag.SENIOR_FRIENDLY)) {
            candidates.add("어르신도 편함");
        }
        String rest = normalizeRestDate(restDate);
        if (rest != null) {
            candidates.add("휴무: " + rest);
        }
        return List.copyOf(candidates.subList(0, Math.min(MAX_FACTS, candidates.size())));
    }

    private static String walkingText(WalkingLevel walking) {
        return switch (walking) {
            case EASY -> "걷기 쉬움";
            case MODERATE -> "걷기 보통";
            case HARD -> "걷기 많음";
        };
    }

    private static String indoorText(IndoorOutdoor indoor) {
        return switch (indoor) {
            case INDOOR -> "실내";
            case OUTDOOR -> "실외";
            case MIXED -> "실내·실외";
        };
    }

    private static String normalizeRestDate(String restDate) {
        if (restDate == null) {
            return null;
        }
        String text = WHITESPACE.matcher(HTML_TAG.matcher(restDate).replaceAll(" ")).replaceAll(" ").strip();
        if (text.isEmpty()) {
            return null;
        }
        if (text.codePointCount(0, text.length()) <= MAX_REST_DATE_LENGTH) {
            return text;
        }
        int end = text.offsetByCodePoints(0, MAX_REST_DATE_LENGTH);
        return text.substring(0, end).stripTrailing() + "…";
    }
}
