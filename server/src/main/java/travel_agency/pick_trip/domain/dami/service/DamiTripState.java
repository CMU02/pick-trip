package travel_agency.pick_trip.domain.dami.service;

import java.time.LocalDate;
import java.util.List;
import travel_agency.pick_trip.domain.basket.entity.TravelCondition;
import travel_agency.pick_trip.domain.dami.dto.request.DamiTrip;
import travel_agency.pick_trip.domain.dami.dto.response.DamiAction;
import travel_agency.pick_trip.domain.itinerary.scheduling.TravelMode;
import travel_agency.pick_trip.domain.region.Region;

/**
 * 이번 턴 검증된 action을 순서대로 적용한 뒤의 여행 상태.
 *
 * @param companionNote 고를 말에 없는 동행("친구들과"). companion 이 있으면 늘 null 이다.
 */
public record DamiTripState(String region, LocalDate startDate, Integer nights, TravelCondition companion,
                            String companionNote, List<TravelMode> travelModes, List<TravelCondition> styles) {

    /** @param replyNote 이번 답으로 새로 알게 된 동행 말. 요청에 있던 말보다 우선한다. */
    public static DamiTripState of(DamiTrip trip, List<DamiAction> actions, String replyNote) {
        String region = trip == null ? null : regionName(trip.region());
        LocalDate startDate = trip == null || trip.tripDate() == null ? null : trip.tripDate().startDate();
        Integer nights = trip == null || trip.tripDate() == null ? null : trip.tripDate().nights();
        TravelCondition companion = trip == null ? null : trip.companion();
        String note = trip == null ? null : trip.companionNote();
        List<TravelMode> travelModes = trip == null ? null : trip.travelModes();
        List<TravelCondition> styles = trip == null ? null : trip.styles();
        for (DamiAction action : actions == null ? List.<DamiAction>of() : actions) {
            if (action == null || action.type() == null) {
                continue;
            }
            switch (action.type()) {
                case SET_REGION -> region = regionName(action.region());
                case SET_TRIP_DATE -> {
                    startDate = action.startDate();
                    nights = action.nights();
                }
                case SET_COMPANION -> {
                    // 동행을 새로 정하거나 지웠으면 앞서 들은 말은 더 맞지 않는다.
                    companion = action.companion();
                    note = null;
                }
                case SET_TRAVEL_MODES -> travelModes = action.travelModes();
                case SET_STYLES -> styles = action.styles();
                default -> { }
            }
        }
        if (replyNote != null) {
            note = replyNote;
        }
        if (companion != null || note == null || note.isBlank()) {
            note = null;
        }
        return new DamiTripState(region, startDate, nights, companion, note, travelModes, styles);
    }

    public boolean hasTripDate() {
        return startDate != null && nights != null;
    }

    public boolean hasCompanion() {
        return companion != null || companionNote != null;
    }

    /** 지원하지 않거나 빈 지역 코드는 지역이 없는 것으로 본다. */
    private static String regionName(String code) {
        Region region = code == null ? null : DamiActionValidator.tryRegion(code.strip());
        return region == null ? null : region.name();
    }
}
