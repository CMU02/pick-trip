package travel_agency.pick_trip.domain.dami.service;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import travel_agency.pick_trip.domain.dami.dto.request.DamiBasketItem;
import travel_agency.pick_trip.domain.dami.dto.request.DamiTrip;
import travel_agency.pick_trip.domain.dami.dto.response.DamiAction;
import travel_agency.pick_trip.domain.dami.dto.response.DamiMissing;

/** 검증된 action을 trip에 적용한 결과로 일정 만들기에 빠진 것을 센다. */
public final class DamiReadiness {

    /** ItineraryService.MIN_CONTENTS와 같은 값이다. */
    private static final int MIN_PLACES = 2;

    private DamiReadiness() {}

    public record Result(List<DamiMissing> missing, boolean readyToPlan) {}

    public static Result compute(DamiTrip trip, List<DamiAction> validated) {
        // 지원하지 않거나 빈 지역 코드는 지역이 없는 것으로 본다.
        boolean hasRegion = DamiActionValidator.tryRegion(trip.region()) != null;
        boolean hasDate = trip.tripDate() != null;
        Set<String> basket = new HashSet<>();
        if (trip.basket() != null) {
            trip.basket().stream().filter(Objects::nonNull).map(DamiBasketItem::contentId)
                    .filter(Objects::nonNull).forEach(basket::add);
        }
        for (DamiAction a : validated) {
            switch (a.type()) {
                case SET_REGION -> {
                    // 검증기가 같은 지역 SET_REGION은 이미 버렸으므로 여기 오면 지역이 바뀐 것이다.
                    hasRegion = true;
                    basket.clear();
                }
                case SET_TRIP_DATE -> hasDate = true;
                case ADD_PLACES -> { if (a.contentIds() != null) basket.addAll(a.contentIds()); }
                case REMOVE_PLACE -> { if (a.contentIds() != null) a.contentIds().forEach(basket::remove); }
                default -> { }
            }
        }
        List<DamiMissing> missing = new ArrayList<>();
        if (!hasRegion) missing.add(DamiMissing.REGION);
        if (!hasDate) missing.add(DamiMissing.TRIP_DATE);
        if (basket.size() < MIN_PLACES) missing.add(DamiMissing.PLACES);
        return new Result(missing, missing.isEmpty());
    }
}
