package travel_agency.pick_trip.domain.dami.service;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.Objects;
import java.util.Collection;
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
import java.util.function.Predicate;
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

    static final int MAX_NIGHTS = 30;
    private static final int BASKET_LIMIT = 30;
    // 바구니 API의 stayMinutes 범위와 같다.
    private static final int STAY_MIN = 10;
    private static final int STAY_MAX = 480;

    private static final int MAX_REASON_LENGTH = 60;

    private final TravelContentRepository travelContentRepository;

    /** 장소 항목 하나에 남길 값과 그 값을 낸 action의 이유. */
    private record ItemEdit<V>(V value, String reason) {}

    public List<DamiAction> validate(List<DamiAction> proposed, DamiTrip trip, LocalDate today) {
        Map<DamiActionType, DamiAction> kept = new EnumMap<>(DamiActionType.class);
        // 여러 action을 하나로 묶을 때 살아남은 id의 이유를 고를 수 있게 id마다 이유(없으면 null)를 함께 둔다.
        Map<String, String> addIds = new LinkedHashMap<>();
        Map<String, String> removeIds = new LinkedHashMap<>();
        Set<String> basketIds = new HashSet<>();
        if (trip.basket() != null) {
            trip.basket().stream().filter(Objects::nonNull).map(DamiBasketItem::contentId)
                    .filter(Objects::nonNull).forEach(basketIds::add);
        }
        Region currentRegion = tripRegion(trip);

        List<DamiAction> actions = proposed == null ? List.of() : proposed;
        Map<String, ItemEdit<Priority>> priorityEdits = new LinkedHashMap<>();
        Map<String, ItemEdit<Integer>> stayEdits = new LinkedHashMap<>();
        boolean hasAdd = false;
        // ADD_PLACES는 SET_REGION 결과가 기준 지역이 되므로 나머지를 먼저 검증한다.
        for (DamiAction a : actions) {
            if (a == null || a.type() == null) {
                drop(null, "type 없음");
                continue;
            }
            String reason = DamiText.oneLineOrNull(a.reason(), MAX_REASON_LENGTH);
            switch (a.type()) {
                case ADD_PLACES -> {
                    hasAdd = true;
                    if (a.contentIds() != null) {
                        a.contentIds().stream().filter(Objects::nonNull)
                                .forEach(id -> addId(addIds, id, reason));
                    }
                }
                case REMOVE_PLACE -> {
                    List<String> ids = a.contentIds();
                    if (ids == null || ids.isEmpty()) {
                        drop(a.type(), "contentIds 없음");
                    } else if (ids.stream().anyMatch(Objects::isNull) || !basketIds.containsAll(ids)) {
                        drop(a.type(), "바구니에 없는 장소");
                    } else {
                        ids.forEach(id -> addId(removeIds, id, reason));
                    }
                }
                case SET_REGION -> {
                    // 모델은 id 대신 "영주" 같은 이름을 내기도 한다.
                    Region region = DamiTools.parseRegion(a.region());
                    if (region == null) {
                        drop(a.type(), "알 수 없는 지역");
                    } else if (region == currentRegion) {
                        drop(a.type(), "현재 지역과 같아 변경 아님");
                    } else {
                        kept.put(a.type(), regionAction(region, reason));
                    }
                }
                case SET_TRIP_DATE -> {
                    if (a.startDate() == null) {
                        drop(a.type(), "startDate 없음");
                    } else if (a.startDate().isBefore(today)) {
                        drop(a.type(), "과거 시작일");
                    } else if (a.nights() == null || a.nights() < 0 || a.nights() > MAX_NIGHTS) {
                        drop(a.type(), "nights 범위 밖");
                    } else {
                        kept.put(a.type(), new DamiAction(a.type(), null, a.startDate(), a.nights(),
                                null, null, null, null, null, null, null, reason));
                    }
                }
                case SET_COMPANION -> {
                    if (a.companion() != null && !COMPANIONS.contains(a.companion())) {
                        drop(a.type(), "동행 값 아님");
                    } else {
                        kept.put(a.type(), new DamiAction(a.type(), null, null, null,
                                a.companion(), null, null, null, null, null, null, reason));
                    }
                }
                case SET_STYLES -> {
                    if (a.styles() == null || !STYLES.containsAll(a.styles())) {
                        drop(a.type(), "스타일 값 아님");
                    } else {
                        kept.put(a.type(), new DamiAction(a.type(), null, null, null, null,
                                a.styles().stream().distinct().toList(), null, null, null, null, null, reason));
                    }
                }
                case SET_TRAVEL_MODES -> {
                    if (a.travelModes() == null || a.travelModes().isEmpty() || a.travelModes().stream().anyMatch(Objects::isNull)) {
                        drop(a.type(), "이동수단 없음 또는 null 포함");
                    } else {
                        kept.put(a.type(), new DamiAction(a.type(), null, null, null, null, null,
                                a.travelModes().stream().distinct().toList(), null, null, null, null, reason));
                    }
                }
                case SET_DEPART_TIME -> {
                    LocalTime t = a.departTime();
                    if (t == null || t.isBefore(GenerateItineraryRequest.DAY_START_MIN)
                            || t.isAfter(GenerateItineraryRequest.DAY_START_MAX)) {
                        drop(a.type(), "출발 시각 없음 또는 범위 밖");
                    } else {
                        kept.put(a.type(), new DamiAction(a.type(), null, null, null, null, null, null, null,
                                null, null, t, reason));
                    }
                }
                case SET_PRIORITY -> {
                    if (a.priority() == null) {
                        drop(a.type(), "priority 없음");
                    } else if (itemIdsValid(a, basketIds)) {
                        a.contentIds().forEach(id -> {
                            priorityEdits.remove(id);
                            priorityEdits.put(id, new ItemEdit<>(a.priority(), reason));
                        });
                    }
                }
                case SET_STAY_MINUTES -> {
                    if (a.stayMinutes() == null || a.stayMinutes() < STAY_MIN || a.stayMinutes() > STAY_MAX) {
                        drop(a.type(), "머무는 시간 범위 밖");
                    } else if (itemIdsValid(a, basketIds)) {
                        a.contentIds().forEach(id -> {
                            stayEdits.remove(id);
                            stayEdits.put(id, new ItemEdit<>(a.stayMinutes(), reason));
                        });
                    }
                }
                default -> drop(a.type(), "처리할 수 없는 타입");
            }
        }
        if (!removeIds.isEmpty()) {
            kept.put(DamiActionType.REMOVE_PLACE, new DamiAction(DamiActionType.REMOVE_PLACE,
                    null, null, null, null, null, null, List.copyOf(removeIds.keySet()), null, null, null,
                    firstReason(removeIds.values())));
        }
        if (hasAdd) {
            addPlaces(addIds, basketIds, removeIds.keySet(), currentRegion, kept);
            // 빼기와 담기가 함께 오면 바꾸기라, 새 곳을 못 담았는데 빼면 일정만 줄어든다.
            // 담으려던 곳이 이미 모두 바구니에 있으면 바꾼 결과가 되므로 뺀다.
            boolean alreadyInBasket = !addIds.isEmpty() && basketIds.containsAll(addIds.keySet());
            if (!removeIds.isEmpty() && !kept.containsKey(DamiActionType.ADD_PLACES) && !alreadyInBasket) {
                kept.remove(DamiActionType.REMOVE_PLACE);
                // 항목 편집을 거르기 전에 비워야 남는 장소의 편집이 살아 있다.
                removeIds.clear();
                drop(DamiActionType.REMOVE_PLACE, "바꿀 장소를 담지 못함");
            }
        }
        // 같은 턴 SET_REGION이 장소 지역으로 바뀌어 지금 지역과 같아졌으면 변경이 아니다.
        DamiAction setRegion = kept.get(DamiActionType.SET_REGION);
        if (setRegion != null && Region.fromCode(setRegion.region()) == currentRegion) {
            kept.remove(DamiActionType.SET_REGION);
        }
        dropUnchanged(kept, trip);

        List<DamiAction> result = new ArrayList<>(kept.values());
        // 지역이 바뀌면 바구니가 비므로 항목 편집은 모두 버린다. 같은 턴에 빠지는 id는 그 id만 뺀다.
        if (kept.containsKey(DamiActionType.SET_REGION)) {
            if (!priorityEdits.isEmpty() || !stayEdits.isEmpty()) {
                drop(DamiActionType.SET_REGION, "지역 변경과 함께 온 항목 편집을 버림");
            }
        } else {
            groupByValue(priorityEdits, removeIds.keySet(), (edit, ids) -> new DamiAction(DamiActionType.SET_PRIORITY,
                    null, null, null, null, null, null, ids, edit.value(), null, null,
                    edit.reason()), result);
            groupByValue(stayEdits, removeIds.keySet(), (edit, ids) -> new DamiAction(DamiActionType.SET_STAY_MINUTES,
                    null, null, null, null, null, null, ids, null, edit.value(), null,
                    edit.reason()), result);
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

    /** 값이 같은 항목을 action 하나로 묶는다. 이유는 묶인 항목 가운데 처음으로 비지 않은 것이다. */
    private static <V> void groupByValue(Map<String, ItemEdit<V>> edits, Set<String> removeIds,
                                         BiFunction<ItemEdit<V>, List<String>, DamiAction> factory,
                                         List<DamiAction> out) {
        Map<V, Map<String, String>> grouped = new LinkedHashMap<>();
        edits.forEach((id, edit) -> {
            if (!removeIds.contains(id)) {
                grouped.computeIfAbsent(edit.value(), v -> new LinkedHashMap<>()).put(id, edit.reason());
            }
        });
        grouped.forEach((value, reasons) -> out.add(factory.apply(
                new ItemEdit<>(value, firstReason(reasons.values())), List.copyOf(reasons.keySet()))));
    }

    /** 처음 나온 순서를 지키며 id를 더한다. 앞선 action에 이유가 없었으면 이번 이유로 채운다. */
    private static void addId(Map<String, String> ids, String id, String reason) {
        if (ids.get(id) == null) {
            ids.put(id, reason);
        }
    }

    private static String firstReason(Collection<String> reasons) {
        return reasons.stream().filter(Objects::nonNull).findFirst().orElse(null);
    }

    /** 지금 상태와 같은 값으로 다시 정하는 action은 바뀐 것이 아니므로 버린다. */
    private static void dropUnchanged(Map<DamiActionType, DamiAction> kept, DamiTrip trip) {
        dropIf(kept, DamiActionType.SET_TRIP_DATE, a -> trip.tripDate() != null
                && a.startDate().equals(trip.tripDate().startDate()) && a.nights().equals(trip.tripDate().nights()));
        // 말로 기억한 동행이 있으면 동행 값이 이미 비어 있어도 해제는 그 말을 지우는 변경이다.
        dropIf(kept, DamiActionType.SET_COMPANION, a -> a.companion() == trip.companion()
                && (a.companion() != null || trip.companionNote() == null || trip.companionNote().isBlank()));
        dropIf(kept, DamiActionType.SET_STYLES, a -> sameValues(a.styles(), trip.styles()));
        dropIf(kept, DamiActionType.SET_TRAVEL_MODES, a -> sameValues(a.travelModes(), trip.travelModes()));
        // 앱은 지역이나 날짜가 바뀌면 출발 시각을 비우므로, 함께 온 출발 시각은 지금과 같아도 다시 정해야 남는다.
        if (!kept.containsKey(DamiActionType.SET_REGION) && !kept.containsKey(DamiActionType.SET_TRIP_DATE)) {
            dropIf(kept, DamiActionType.SET_DEPART_TIME, a -> a.departTime().equals(trip.departTime()));
        }
    }

    private static void dropIf(Map<DamiActionType, DamiAction> kept, DamiActionType type,
                               Predicate<DamiAction> unchanged) {
        DamiAction action = kept.get(type);
        if (action != null && unchanged.test(action)) {
            kept.remove(type);
            drop(type, "지금 상태와 같아 변경 아님");
        }
    }

    /** 순서와 중복은 가리지 않는다. null 은 빈 목록과 같다. */
    private static <V> boolean sameValues(List<V> a, List<V> b) {
        return new HashSet<>(a == null ? List.<V>of() : a).equals(new HashSet<>(b == null ? List.<V>of() : b));
    }

    private void addPlaces(Map<String, String> requested, Set<String> basketIds, Set<String> removeIds,
                           Region currentRegion, Map<DamiActionType, DamiAction> kept) {
        DamiAction setRegion = kept.get(DamiActionType.SET_REGION);
        // 이미 바구니에 있는 id는 no-op이라 뺀다(지역을 바꾸면 바구니가 비므로 빼지 않는다). 조회는 상한만큼만 한다.
        List<String> ids = new ArrayList<>();
        for (String id : requested.keySet()) {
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
            // 서버가 장소 지역을 따라간 것이라 사용자에게 전할 이유가 없다.
            regionChange = regionAction(placeRegion, null);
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
                null, null, null, null, null, null, added, null, null, null,
                firstReason(added.stream().map(requested::get).toList())));
    }

    /** 바구니에 실제로 담긴 장소의 지역. 앱의 trip.region이 바구니와 어긋날 수 있어 내용으로 판단한다. 섞였거나 못 찾으면 trip.region. */
    private Region basketRegion(Set<String> basketIds, Region fallback) {
        Set<Region> regions = new HashSet<>();
        travelContentRepository.findAllById(List.copyOf(basketIds)).forEach(c -> regions.add(c.getRegion()));
        return regions.size() == 1 ? regions.iterator().next() : fallback;
    }

    private static DamiAction regionAction(Region region, String reason) {
        return new DamiAction(DamiActionType.SET_REGION, region.name(), null, null, null, null, null, null, null, null, null,
                reason);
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
