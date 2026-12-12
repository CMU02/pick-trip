package travel_agency.pick_trip.domain.dami.dto.response;

import java.util.List;

public record DamiMessageResponse(
        String text,
        DamiMood mood,
        List<DamiPlace> places,
        List<DamiAction> actions,
        List<String> suggestions,
        List<DamiMissing> missing,
        boolean readyToPlan) {}
