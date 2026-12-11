package travel_agency.pick_trip.domain.content.service;

import java.util.Set;
import travel_agency.pick_trip.domain.content.entity.FamilyTag;
import travel_agency.pick_trip.domain.content.entity.IndoorOutdoor;
import travel_agency.pick_trip.domain.content.entity.WalkingLevel;

public record ContentTraits(WalkingLevel walkingLevel, IndoorOutdoor indoorOutdoor, Set<FamilyTag> familyTags) {

    public ContentTraits {
        familyTags = familyTags == null ? Set.of() : Set.copyOf(familyTags);
    }
}
