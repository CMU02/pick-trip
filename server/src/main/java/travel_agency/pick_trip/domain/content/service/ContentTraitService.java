package travel_agency.pick_trip.domain.content.service;

import java.time.LocalDateTime;
import java.util.Collection;
import java.util.EnumSet;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import travel_agency.pick_trip.domain.content.entity.ContentDetail;
import travel_agency.pick_trip.domain.content.entity.FamilyTag;
import travel_agency.pick_trip.domain.content.entity.TravelContent;
import travel_agency.pick_trip.domain.content.entity.WalkingLevel;
import travel_agency.pick_trip.domain.content.repository.ContentDetailRepository;

/**
 * 규칙 값과 사람이 검수한 보정 값을 합쳐 상세의 검수 필드에 적용한다.
 * 트랜잭션은 호출자가 소유한다.
 */
@Service
@RequiredArgsConstructor
public class ContentTraitService {

    private final ContentTraitOverrides overrides;
    private final ContentDetailRepository contentDetailRepository;

    public void applyTraits(TravelContent content, String lclsSystm1, String lclsSystm2) {
        ContentDetail detail = content.getDetail();
        if (detail == null) {
            detail = ContentDetail.builder().build();
            content.assignDetail(detail);
        }
        ContentTraits rules = ContentTraitRules.compute(content.getContentTypeId(), content.getTitle(),
                lclsSystm1, lclsSystm2, detail.getChkBabyCarriage(), detail.getParking());
        ContentTraitOverrides.Override override = overrides.find(content.getSourceContentId()).orElse(null);

        WalkingLevel walking = rules.walkingLevel();
        var indoor = rules.indoorOutdoor();
        Set<FamilyTag> overrideTags = null;
        if (override != null) {
            walking = override.walkingLevel() != null ? override.walkingLevel() : walking;
            indoor = override.indoorOutdoor() != null ? override.indoorOutdoor() : indoor;
            overrideTags = override.familyTags();
        }
        Set<FamilyTag> tags = overrideTags != null ? overrideTags
                : ContentTraitRules.withWalkingLevel(walking, rules.familyTags());

        LocalDateTime verifiedAt = null;
        if (override != null) {
            verifiedAt = detail.getDataVerifiedAt() != null ? detail.getDataVerifiedAt() : LocalDateTime.now();
        }
        detail.updateTraits(walking, indoor, tags, verifiedAt);
    }

    /**
     * 추천용: ID들의 검수 값을 한 번에 조회한다. DB에 없는 ID와 검수 값이 한 번도 적용되지 않은 상세
     * ({@code walkingLevel}·{@code indoorOutdoor}가 모두 null)는 키가 없어 호출자가 1차 규칙으로 대체한다.
     * 모르는 태그 문자열은 버린다. null·빈 입력은 조회 없이 빈 맵을 돌려준다.
     */
    @Transactional(readOnly = true)
    public Map<String, ContentTraits> findTraits(Collection<String> contentIds) {
        if (contentIds == null || contentIds.isEmpty()) {
            return Map.of();
        }
        return contentDetailRepository.findAllById(contentIds).stream()
                .filter(d -> d.getWalkingLevel() != null || d.getIndoorOutdoor() != null)
                .collect(Collectors.toMap(ContentDetail::getSourceContentId, d -> new ContentTraits(
                        d.getWalkingLevel(), d.getIndoorOutdoor(), toKnownTags(d.getFamilyTags()))));
    }

    private static Set<FamilyTag> toKnownTags(Set<String> names) {
        Set<FamilyTag> tags = EnumSet.noneOf(FamilyTag.class);
        for (String name : names) {
            try {
                tags.add(FamilyTag.valueOf(name));
            } catch (IllegalArgumentException ignored) {
                // 알 수 없는 태그는 버린다
            }
        }
        return tags;
    }
}
