package travel_agency.pick_trip.domain.content.service;

import java.util.EnumSet;
import java.util.List;
import java.util.Set;
import java.util.regex.Pattern;
import travel_agency.pick_trip.domain.content.entity.FamilyTag;
import travel_agency.pick_trip.domain.content.entity.IndoorOutdoor;
import travel_agency.pick_trip.domain.content.entity.WalkingLevel;

/**
 * TourAPI 분류·상세 필드로 걷기 난이도, 실내외, 가족 태그를 계산하는 규칙.
 */
public final class ContentTraitRules {

    private static final List<String> HARD_KEYWORDS = List.of("산성", "계곡", "폭포", "등산", "둘레길", "숲길", "자락길");
    /**
     * "토지길 1코스"처럼 이름 붙은 길을 번호로 나눈 코스. 토지길은 한 코스가 13~18km다.
     * "길"이나 "코스"만 보면 벽화길, 드라이브 코스까지 걸리므로 둘이 이어질 때만 본다.
     * 설명의 거리는 쓰지 않는다. 다른 코스나 전체 길이, 레일바이크 구간의 거리가 섞여 있다.
     */
    private static final Pattern NUMBERED_TRAIL = Pattern.compile("길[\\s(\\[]*제?\\s*\\d+\\s*코스");

    private ContentTraitRules() {
    }

    // 걷기 난이도에 달린 태그(KID_FRIENDLY, SENIOR_FRIENDLY)는 보정까지 확정된 뒤 withWalkingLevel로 맞춘다.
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

    public static Set<FamilyTag> withWalkingLevel(WalkingLevel walkingLevel, Set<FamilyTag> tags) {
        Set<FamilyTag> result = EnumSet.noneOf(FamilyTag.class);
        result.addAll(tags);
        if (walkingLevel == WalkingLevel.EASY && result.contains(FamilyTag.PARKING)) {
            result.add(FamilyTag.SENIOR_FRIENDLY);
        }
        // 레포츠(28)·체험 분류에는 몇 시간씩 걷는 도보 코스도 들어 있어 분류만으로 아이에게 좋다고 볼 수 없다.
        if (walkingLevel == WalkingLevel.HARD) {
            result.remove(FamilyTag.KID_FRIENDLY);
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
        return name.endsWith("산") || HARD_KEYWORDS.stream().anyMatch(name::contains)
                // "토지길(1코스)"처럼 번호를 괄호에 적기도 해 괄호를 지우지 않은 제목으로 본다.
                || NUMBERED_TRAIL.matcher(title).find();
    }

    private static boolean isAny(String value, String... candidates) {
        return value != null && List.of(candidates).contains(value);
    }
}
