package travel_agency.pick_trip.domain.content.service;

import java.time.LocalDateTime;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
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
                : ContentTraitRules.withSeniorTag(walking, rules.familyTags());

        LocalDateTime verifiedAt = null;
        if (override != null) {
            verifiedAt = detail.getDataVerifiedAt() != null ? detail.getDataVerifiedAt() : LocalDateTime.now();
        }
        detail.updateTraits(walking, indoor, tags, verifiedAt);
    }
}
