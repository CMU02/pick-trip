package travel_agency.pick_trip.domain.content.service;

import java.util.EnumSet;
import java.util.List;
import java.util.Set;
import travel_agency.pick_trip.domain.content.entity.FamilyTag;
import travel_agency.pick_trip.domain.content.entity.IndoorOutdoor;
import travel_agency.pick_trip.domain.content.entity.WalkingLevel;

/**
 * TourAPI 분류·상세 필드로 걷기 난이도, 실내외, 가족 태그를 계산하는 규칙.
 */
public final class ContentTraitRules {

    private static final List<String> HARD_KEYWORDS = List.of("산성", "계곡", "폭포", "등산", "둘레길", "숲길");

    private ContentTraitRules() {
    }

    // SENIOR_FRIENDLY는 걷기 난이도가 확정된 뒤 withSeniorTag로 더한다.
    public static ContentTraits compute(String contentTypeId, String title, String lclsSystm1,
                                        String lclsSystm2, String chkBabyCarriage, String parking) {
        Set<FamilyTag> tags = EnumSet.noneOf(FamilyTag.class);
        if (isAvailable(chkBabyCarriage)) {
            tags.add(FamilyTag.STROLLER_OK);
        }
        if (isAvailable(parking)) {
            tags.add(FamilyTag.PARKING);
        }
        if (isAny(lclsSystm1, "EX", "LS") || isAny(lclsSystm2, "VE02") || isAny(contentTypeId, "28")) {
            tags.add(FamilyTag.KID_FRIENDLY);
        }
        return new ContentTraits(walkingLevel(contentTypeId, title, lclsSystm1),
                indoorOutdoor(contentTypeId, lclsSystm1, lclsSystm2), tags);
    }

    public static Set<FamilyTag> withSeniorTag(WalkingLevel walkingLevel, Set<FamilyTag> tags) {
        Set<FamilyTag> result = EnumSet.noneOf(FamilyTag.class);
        result.addAll(tags);
        if (walkingLevel == WalkingLevel.EASY && result.contains(FamilyTag.PARKING)) {
            result.add(FamilyTag.SENIOR_FRIENDLY);
        }
        return Set.copyOf(result);
    }

    public static boolean isAvailable(String text) {
        if (text == null || text.isBlank()) {
            return false;
        }
        if (text.contains("불가") || text.contains("없음") || text.contains("불능")) {
            return false;
        }
        return text.contains("가능") || text.contains("있음");
    }

    private static IndoorOutdoor indoorOutdoor(String type, String lcls1, String lcls2) {
        if (isAny(type, "39", "14") || isAny(lcls2, "VE06", "VE07", "VE09")) {
            return IndoorOutdoor.INDOOR;
        }
        if (isAny(lcls1, "NA", "EV", "LS") || isAny(type, "15", "28") || isAny(lcls2, "VE03")) {
            return IndoorOutdoor.OUTDOOR;
        }
        return IndoorOutdoor.MIXED;
    }

    private static WalkingLevel walkingLevel(String type, String title, String lcls1) {
        if (isAny(type, "39", "14", "38") || isAny(lcls1, "FD", "SH")) {
            return WalkingLevel.EASY;
        }
        if (isHardTitle(title)) {
            return WalkingLevel.HARD;
        }
        return WalkingLevel.MODERATE;
    }

    // shortcut: 신분류 코드표(lclsSystmCode2)를 저장소에서 확인할 수 없어 제목 키워드로 HARD를 판정한다. 코드표를 확인하면 분류 코드 기준으로 바꾼다.
    private static boolean isHardTitle(String title) {
        if (title == null) {
            return false;
        }
        String name = title.replaceAll("\\(.*?\\)", "").trim();
        return name.endsWith("산") || HARD_KEYWORDS.stream().anyMatch(name::contains);
    }

    private static boolean isAny(String value, String... candidates) {
        return value != null && List.of(candidates).contains(value);
    }
}
