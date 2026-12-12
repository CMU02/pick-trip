package travel_agency.pick_trip.domain.dami.service;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.EnumSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import travel_agency.pick_trip.domain.basket.entity.TravelCondition;
import travel_agency.pick_trip.domain.content.entity.DataStatus;
import travel_agency.pick_trip.domain.content.entity.TravelContent;
import travel_agency.pick_trip.domain.content.repository.TravelContentRepository;
import travel_agency.pick_trip.domain.dami.dto.request.DamiBasketItem;
import travel_agency.pick_trip.domain.dami.dto.request.DamiTrip;
import travel_agency.pick_trip.domain.dami.dto.response.DamiAction;
import travel_agency.pick_trip.domain.dami.dto.response.DamiActionType;
import travel_agency.pick_trip.domain.region.Region;
import travel_agency.pick_trip.gloal.error.exception.ContentException;

/** Haiku가 제안한 action을 검증해 통과한 것만 적용 순서로 돌려준다. DB는 읽기만 한다. */
@Slf4j
@Component
@RequiredArgsConstructor
public class DamiActionValidator {

    // EnumSet은 contains(null)이 false라 null 원소에도 NPE가 나지 않는다.
    private static final Set<TravelCondition> COMPANIONS =
            EnumSet.of(TravelCondition.WITH_CHILD, TravelCondition.WITH_PARENTS, TravelCondition.WHOLE_FAMILY);
    private static final Set<TravelCondition> STYLES = EnumSet.of(TravelCondition.LESS_WALKING,
            TravelCondition.NATURE_FOCUSED, TravelCondition.EXPERIENCE_FOCUSED,
            TravelCondition.FOOD_FOCUSED, TravelCondition.INDOOR_ALTERNATIVE);

    private final TravelContentRepository travelContentRepository;

    public List<DamiAction> validate(List<DamiAction> proposed, DamiTrip trip, LocalDate today) {
        Map<DamiActionType, DamiAction> kept = new EnumMap<>(DamiActionType.class);
        LinkedHashSet<String> addIds = new LinkedHashSet<>();
        LinkedHashSet<String> removeIds = new LinkedHashSet<>();
        List<String> basketIds = trip.basket() == null ? List.of()
                : trip.basket().stream().map(DamiBasketItem::contentId).toList();

        List<DamiAction> actions = proposed == null ? List.of() : proposed;
        // 1차: ADD_PLACES 외 action 검증 (SET_REGION이 ADD_PLACES의 기준 지역이 되므로 먼저)
        for (DamiAction a : actions) {
            if (a == null || a.type() == null) {
                drop(null, "type 없음");
                continue;
            }
            switch (a.type()) {
                case ADD_PLACES -> { }
                case REMOVE_PLACE -> {
                    List<String> ids = a.contentIds();
                    if (ids == null || ids.isEmpty() || !basketIds.containsAll(ids)) {
                        drop(a.type(), "바구니에 없는 장소");
                    } else {
                        removeIds.addAll(ids);
                    }
                }
                default -> {
                    String reason = invalidReason(a, today);
                    if (reason != null) {
                        drop(a.type(), reason);
                    } else if (a.type() == DamiActionType.SET_REGION) {
                        kept.put(a.type(), regionAction(Region.fromCode(a.region())));
                    } else {
                        kept.put(a.type(), a); // 같은 타입은 마지막 것만
                    }
                }
            }
        }
        if (!removeIds.isEmpty()) {
            kept.put(DamiActionType.REMOVE_PLACE, new DamiAction(DamiActionType.REMOVE_PLACE,
                    null, null, null, null, null, null, List.copyOf(removeIds)));
        }

        boolean regionSetThisTurn = kept.containsKey(DamiActionType.SET_REGION);
        for (DamiAction a : actions) {
            if (a != null && a.type() == DamiActionType.ADD_PLACES && a.contentIds() != null) {
                addIds.addAll(a.contentIds());
            }
        }
        if (actions.stream().anyMatch(a -> a != null && a.type() == DamiActionType.ADD_PLACES)) {
            addPlaces(addIds, trip, regionSetThisTurn, kept);
        }

        return kept.values().stream().sorted(Comparator.comparing(DamiAction::type)).toList();
    }

    private void addPlaces(LinkedHashSet<String> ids, DamiTrip trip, boolean regionSetThisTurn,
                           Map<DamiActionType, DamiAction> kept) {
        List<TravelContent> found = travelContentRepository.findAllById(ids).stream()
                .filter(c -> c.getDataStatus() == DataStatus.ACTIVE)
                .toList();
        if (found.isEmpty()) {
            drop(DamiActionType.ADD_PLACES, "조회되는 활성 장소 없음");
            return;
        }
        Set<Region> regions = new LinkedHashSet<>();
        found.forEach(c -> regions.add(c.getRegion()));
        if (regions.size() > 1) {
            drop(DamiActionType.ADD_PLACES, "여러 지역 혼합");
            return;
        }
        Region placeRegion = regions.iterator().next();
        Region base = regionSetThisTurn ? Region.fromCode(kept.get(DamiActionType.SET_REGION).region())
                : tripRegion(trip);
        if (placeRegion != base) {
            boolean basketFilled = !regionSetThisTurn && trip.basket() != null && !trip.basket().isEmpty();
            if (basketFilled) {
                drop(DamiActionType.ADD_PLACES, "바구니가 찬 상태에서 다른 지역");
                return;
            }
            kept.put(DamiActionType.SET_REGION, regionAction(placeRegion));
        }
        // 조회 순서가 아닌 요청 순서를 유지한다
        List<String> okIds = new ArrayList<>(ids);
        Set<String> foundIds = new LinkedHashSet<>();
        found.forEach(c -> foundIds.add(c.getSourceContentId()));
        okIds.retainAll(foundIds);
        kept.put(DamiActionType.ADD_PLACES, new DamiAction(DamiActionType.ADD_PLACES,
                null, null, null, null, null, null, okIds));
    }

    private static DamiAction regionAction(Region region) {
        return new DamiAction(DamiActionType.SET_REGION, region.name(), null, null, null, null, null, null);
    }

    private static Region tripRegion(DamiTrip trip) {
        if (trip.region() == null) {
            return null;
        }
        try {
            return Region.fromCode(trip.region());
        } catch (ContentException e) {
            return null;
        }
    }

    /** 통과면 null, 아니면 버리는 사유. */
    private static String invalidReason(DamiAction a, LocalDate today) {
        return switch (a.type()) {
            case SET_REGION -> tryRegion(a.region()) ? null : "알 수 없는 지역";
            case SET_TRIP_DATE -> a.startDate() == null || a.startDate().isBefore(today) ? "과거 시작일"
                    : a.nights() == null || a.nights() < 0 || a.nights() > 30 ? "nights 범위 밖" : null;
            case SET_COMPANION -> a.companion() == null || COMPANIONS.contains(a.companion()) ? null : "동행 값 아님";
            case SET_STYLES -> a.styles() != null && STYLES.containsAll(a.styles())
                    ? null : "스타일 값 아님";
            case SET_TRAVEL_MODES -> a.travelModes() == null || a.travelModes().isEmpty() ? "이동수단 없음" : null;
            default -> null;
        };
    }

    private static boolean tryRegion(String code) {
        try {
            Region.fromCode(code);
            return true;
        } catch (ContentException e) {
            return false;
        }
    }

    private static void drop(DamiActionType type, String reason) {
        log.info("담이 action 버림 type={} reason={}", type, reason);
    }
}
