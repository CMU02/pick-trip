package travel_agency.pick_trip.domain.dami.service;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.Objects;
import java.util.Comparator;
import java.util.HashSet;
import java.util.EnumMap;
import java.util.EnumSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.BiFunction;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import travel_agency.pick_trip.domain.basket.entity.Priority;
import travel_agency.pick_trip.domain.basket.entity.TravelCondition;
import travel_agency.pick_trip.domain.content.entity.DataStatus;
import travel_agency.pick_trip.domain.content.entity.TravelContent;
import travel_agency.pick_trip.domain.content.repository.TravelContentRepository;
import travel_agency.pick_trip.domain.content.service.ContentSummaries;
import travel_agency.pick_trip.domain.dami.dto.request.DamiBasketItem;
import travel_agency.pick_trip.domain.dami.dto.request.DamiTrip;
import travel_agency.pick_trip.domain.dami.dto.response.DamiAction;
import travel_agency.pick_trip.domain.dami.dto.response.DamiActionType;
import travel_agency.pick_trip.domain.itinerary.dto.request.GenerateItineraryRequest;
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

    private static final int BASKET_LIMIT = 30;
    // 바구니 API의 stayMinutes 범위와 같다.
    private static final int STAY_MIN = 10;
    private static final int STAY_MAX = 480;

    private final TravelContentRepository travelContentRepository;

    public List<DamiAction> validate(List<DamiAction> proposed, DamiTrip trip, LocalDate today) {
        Map<DamiActionType, DamiAction> kept = new EnumMap<>(DamiActionType.class);
        LinkedHashSet<String> addIds = new LinkedHashSet<>();
        LinkedHashSet<String> removeIds = new LinkedHashSet<>();
        Set<String> basketIds = new HashSet<>();
        if (trip.basket() != null) {
            trip.basket().stream().filter(Objects::nonNull).map(DamiBasketItem::contentId)
                    .filter(Objects::nonNull).forEach(basketIds::add);
        }
        Region currentRegion = tripRegion(trip);

        List<DamiAction> actions = proposed == null ? List.of() : proposed;
        Map<String, Priority> priorityEdits = new LinkedHashMap<>();
        Map<String, Integer> stayEdits = new LinkedHashMap<>();
        boolean hasAdd = false;
        // ADD_PLACES는 SET_REGION 결과가 기준 지역이 되므로 나머지를 먼저 검증한다.
        for (DamiAction a : actions) {
            if (a == null || a.type() == null) {
                drop(null, "type 없음");
                continue;
            }
            switch (a.type()) {
                case ADD_PLACES -> {
                    hasAdd = true;
                    if (a.contentIds() != null) {
                        a.contentIds().stream().filter(Objects::nonNull).forEach(addIds::add);
                    }
                }
                case REMOVE_PLACE -> {
                    List<String> ids = a.contentIds();
                    if (ids == null || ids.isEmpty()) {
                        drop(a.type(), "contentIds 없음");
                    } else if (ids.stream().anyMatch(Objects::isNull) || !basketIds.containsAll(ids)) {
                        drop(a.type(), "바구니에 없는 장소");
                    } else {
                        removeIds.addAll(ids);
                    }
                }
                case SET_REGION -> {
                    Region region = tryRegion(a.region());
                    if (region == null) {
                        drop(a.type(), "알 수 없는 지역");
                    } else if (region == currentRegion) {
                        drop(a.type(), "현재 지역과 같아 변경 아님");
                    } else {
                        kept.put(a.type(), regionAction(region));
                    }
                }
                case SET_TRIP_DATE -> {
                    if (a.startDate() == null) {
                        drop(a.type(), "startDate 없음");
                    } else if (a.startDate().isBefore(today)) {
                        drop(a.type(), "과거 시작일");
                    } else if (a.nights() == null || a.nights() < 0 || a.nights() > 30) {
                        drop(a.type(), "nights 범위 밖");
                    } else {
                        kept.put(a.type(), new DamiAction(a.type(), null, a.startDate(), a.nights(),
                                null, null, null, null, null, null, null));
                    }
                }
                case SET_COMPANION -> {
                    if (a.companion() != null && !COMPANIONS.contains(a.companion())) {
                        drop(a.type(), "동행 값 아님");
                    } else {
                        kept.put(a.type(), new DamiAction(a.type(), null, null, null,
                                a.companion(), null, null, null, null, null, null));
                    }
                }
                case SET_STYLES -> {
                    if (a.styles() == null || !STYLES.containsAll(a.styles())) {
                        drop(a.type(), "스타일 값 아님");
                    } else {
                        kept.put(a.type(), new DamiAction(a.type(), null, null, null, null,
                                a.styles().stream().distinct().toList(), null, null, null, null, null));
                    }
                }
                case SET_TRAVEL_MODES -> {
                    if (a.travelModes() == null || a.travelModes().isEmpty() || a.travelModes().stream().anyMatch(Objects::isNull)) {
                        drop(a.type(), "이동수단 없음 또는 null 포함");
                    } else {
                        kept.put(a.type(), new DamiAction(a.type(), null, null, null, null, null,
                                a.travelModes().stream().distinct().toList(), null, null, null, null));
                    }
                }
                case SET_DEPART_TIME -> {
                    LocalTime t = a.departTime();
                    if (t == null || t.isBefore(GenerateItineraryRequest.DAY_START_MIN)
                            || t.isAfter(GenerateItineraryRequest.DAY_START_MAX)) {
                        drop(a.type(), "출발 시각 없음 또는 범위 밖");
                    } else {
                        kept.put(a.type(), new DamiAction(a.type(), null, null, null, null, null, null, null,
                                null, null, t));
                    }
                }
                case SET_PRIORITY -> {
                    if (a.priority() == null) {
                        drop(a.type(), "priority 없음");
                    } else if (itemIdsValid(a, basketIds)) {
                        a.contentIds().forEach(id -> {
                            priorityEdits.remove(id);
                            priorityEdits.put(id, a.priority());
                        });
                    }
                }
                case SET_STAY_MINUTES -> {
                    if (a.stayMinutes() == null || a.stayMinutes() < STAY_MIN || a.stayMinutes() > STAY_MAX) {
                        drop(a.type(), "머무는 시간 범위 밖");
                    } else if (itemIdsValid(a, basketIds)) {
                        a.contentIds().forEach(id -> {
                            stayEdits.remove(id);
                            stayEdits.put(id, a.stayMinutes());
                        });
                    }
                }
                default -> drop(a.type(), "처리할 수 없는 타입");
            }
        }
        if (!removeIds.isEmpty()) {
            kept.put(DamiActionType.REMOVE_PLACE, new DamiAction(DamiActionType.REMOVE_PLACE,
                    null, null, null, null, null, null, List.copyOf(removeIds), null, null, null));
        }
        if (hasAdd) {
            addPlaces(addIds, basketIds, removeIds, currentRegion, kept);
        }
        // 같은 턴 SET_REGION이 장소 지역으로 바뀌어 지금 지역과 같아졌으면 변경이 아니다.
        DamiAction setRegion = kept.get(DamiActionType.SET_REGION);
        if (setRegion != null && Region.fromCode(setRegion.region()) == currentRegion) {
            kept.remove(DamiActionType.SET_REGION);
        }

        List<DamiAction> result = new ArrayList<>(kept.values());
        // 지역이 바뀌면 바구니가 비므로 항목 편집은 모두 버린다. 같은 턴에 빠지는 id는 그 id만 뺀다.
        if (kept.containsKey(DamiActionType.SET_REGION)) {
            if (!priorityEdits.isEmpty() || !stayEdits.isEmpty()) {
                drop(DamiActionType.SET_REGION, "지역 변경과 함께 온 항목 편집을 버림");
            }
        } else {
            groupByValue(priorityEdits, removeIds, (value, ids) -> new DamiAction(DamiActionType.SET_PRIORITY,
                    null, null, null, null, null, null, ids, value, null, null), result);
            groupByValue(stayEdits, removeIds, (value, ids) -> new DamiAction(DamiActionType.SET_STAY_MINUTES,
                    null, null, null, null, null, null, ids, null, value, null), result);
        }
        // 안정 정렬이라 같은 타입 안에서는 값이 처음 나온 순서가 유지된다.
        return result.stream().sorted(Comparator.comparing(DamiAction::type)).toList();
    }

    /** contentIds 가 비었거나 null 원소가 있거나 바구니 밖 id 가 있으면 action 전체를 버린다. */
    private static boolean itemIdsValid(DamiAction a, Set<String> basketIds) {
        List<String> ids = a.contentIds();
        if (ids == null || ids.isEmpty()) {
            drop(a.type(), "contentIds 없음");
            return false;
        }
        if (ids.stream().anyMatch(Objects::isNull) || !basketIds.containsAll(ids)) {
            drop(a.type(), "바구니에 없는 장소");
            return false;
        }
        return true;
    }

    private static <V> void groupByValue(Map<String, V> edits, Set<String> removeIds,
                                         BiFunction<V, List<String>, DamiAction> factory, List<DamiAction> out) {
        Map<V, List<String>> grouped = new LinkedHashMap<>();
        edits.forEach((id, value) -> {
            if (!removeIds.contains(id)) {
                grouped.computeIfAbsent(value, v -> new ArrayList<>()).add(id);
            }
        });
        grouped.forEach((value, ids) -> out.add(factory.apply(value, List.copyOf(ids))));
    }

    private void addPlaces(LinkedHashSet<String> requested, Set<String> basketIds, Set<String> removeIds,
                           Region currentRegion, Map<DamiActionType, DamiAction> kept) {
        DamiAction setRegion = kept.get(DamiActionType.SET_REGION);
        // 이미 바구니에 있는 id는 no-op이라 뺀다(지역을 바꾸면 바구니가 비므로 빼지 않는다). 조회는 상한만큼만 한다.
        List<String> ids = new ArrayList<>();
        for (String id : requested) {
            if (ids.size() < BASKET_LIMIT && (setRegion != null || !basketIds.contains(id))) {
                ids.add(id);
            }
        }
        if (ids.isEmpty()) {
            drop(DamiActionType.ADD_PLACES, "추가할 새 id 없음(이미 바구니에 있음)");
            return;
        }
        // 카드로 만들 수 없는 장소는 앱이 바구니에 보여 주지 못하므로 담지 않는다(카드 목록과 같은 기준).
        List<TravelContent> found = travelContentRepository.findAllById(List.copyOf(ids)).stream()
                .filter(c -> c.getDataStatus() == DataStatus.ACTIVE)
                .filter(c -> ContentSummaries.fromEntity(c).isPresent())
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
        boolean basketFilled = setRegion == null && !basketIds.isEmpty();
        Region base;
        if (setRegion != null) {
            base = Region.fromCode(setRegion.region());
        } else if (basketFilled) {
            base = basketRegion(basketIds, currentRegion);
        } else {
            base = currentRegion;
        }
        DamiAction regionChange = setRegion;
        if (placeRegion != base) {
            if (basketFilled) {
                drop(DamiActionType.ADD_PLACES, "바구니가 찬 상태에서 다른 지역");
                return;
            }
            regionChange = regionAction(placeRegion);
        }
        // 지금 지역과 같은 SET_REGION은 validate 끝에서 빠지므로, 바구니가 비는지는 최종 지역으로 판단한다.
        boolean clearsBasket = regionChange != null && Region.fromCode(regionChange.region()) != currentRegion;
        int room = clearsBasket ? BASKET_LIMIT : BASKET_LIMIT - (basketIds.size() - removeIds.size());
        // 조회 순서가 아닌 요청 순서를 유지하고, 조회를 통과한 것만으로 남은 자리를 채운다.
        Set<String> foundIds = new HashSet<>();
        found.forEach(c -> foundIds.add(c.getSourceContentId()));
        List<String> added = ids.stream()
                .filter(foundIds::contains)
                .filter(id -> clearsBasket || !basketIds.contains(id))
                .limit(Math.max(room, 0))
                .toList();
        if (added.size() < requested.size()) {
            log.info("담이 ADD_PLACES {}개 제외(이미 담김·조회 실패·바구니 상한)", requested.size() - added.size());
        }
        if (added.isEmpty()) {
            drop(DamiActionType.ADD_PLACES, "바구니 상한 또는 새 장소 없음");
            return;
        }
        if (regionChange != null) {
            kept.put(DamiActionType.SET_REGION, regionChange);
        }
        kept.put(DamiActionType.ADD_PLACES, new DamiAction(DamiActionType.ADD_PLACES,
                null, null, null, null, null, null, added, null, null, null));
    }

    /** 바구니에 실제로 담긴 장소의 지역. 앱의 trip.region이 바구니와 어긋날 수 있어 내용으로 판단한다. 섞였거나 못 찾으면 trip.region. */
    private Region basketRegion(Set<String> basketIds, Region fallback) {
        Set<Region> regions = new HashSet<>();
        travelContentRepository.findAllById(List.copyOf(basketIds)).forEach(c -> regions.add(c.getRegion()));
        return regions.size() == 1 ? regions.iterator().next() : fallback;
    }

    private static DamiAction regionAction(Region region) {
        return new DamiAction(DamiActionType.SET_REGION, region.name(), null, null, null, null, null, null, null, null, null);
    }

    private static Region tripRegion(DamiTrip trip) {
        return tryRegion(trip.region());
    }

    /** 알 수 없는 코드면 null. */
    static Region tryRegion(String code) {
        try {
            return Region.fromCode(code);
        } catch (ContentException e) {
            return null;
        }
    }

    private static void drop(DamiActionType type, String reason) {
        log.info("담이 action 버림 type={} reason={}", type, reason);
    }
}
