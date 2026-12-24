package travel_agency.pick_trip.domain.itinerary.scheduling;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

/**
 * AI 가 빠뜨린 장소를 다시 넣어 일정을 세우고, 넣을 수 없는 장소는 이유를 붙여 돌려준다.
 *
 * <p>먼저 모두 넣고 전체를 다시 계획해 본다. 동선이 가장 좋지만 일차 배분이 통째로 바뀌어, 충분히 들어갈 장소가
 * 있어도 다른 장소가 늦어지거나 하루가 빌 수 있다. 그래서 기준 일정보다 나빠지면 버리고, 기준 일정의 배치를
 * 그대로 둔 채 빈틈에 하나씩 끼워 넣는다.
 */
public final class MissingPlacePlanner {

    private static final int DAY_SOFT_END_MINUTE = SchedulingPolicy.DAY_SOFT_END.toSecondOfDay() / 60;

    private final Map<String, SchedulingPlace> placesById;
    private final Map<String, String> reasonByContentId;
    private final SchedulingContext context;
    /** AI 가 준 일차 수. 이보다 뒤의 일차는 서버가 여행 기간에 맞춰 늘린 것이라 비면 뺀다. */
    private final int aiDayCount;

    private MissingPlacePlanner(Map<String, SchedulingPlace> placesById, Map<String, String> reasonByContentId,
                                SchedulingContext context, int aiDayCount) {
        this.placesById = placesById;
        this.reasonByContentId = reasonByContentId;
        this.context = context;
        this.aiDayCount = aiDayCount;
    }

    /**
     * @param planned       최종 일정
     * @param readded       다시 넣은 장소 id
     * @param unplaced      넣지 못한 장소. 내내 휴무인 장소가 먼저고, 나머지는 넣어 본 순서대로다.
     * @param droppedExtras 고른 장소에 밀려 뺀 AI 추가 장소 id. 사용자가 고르지 않았으므로 알리지 않는다.
     */
    public record Result(PlannedItinerary planned, List<String> readded, List<UnplacedPlace> unplaced,
                         List<String> droppedExtras) {
    }

    /** 끼워 넣을 수 있는 자리와, 넣은 뒤의 하루. */
    private record Slot(int dayPosition, ScheduledDay rebuilt, boolean addsEmptyDay, boolean fillsEmptyDay,
                        int addedTravelMinutes) {

        /** 같으면 먼저 찾은(앞선 일차, 앞선 자리) 쪽을 남긴다. */
        static final Comparator<Slot> PREFERENCE = Comparator.comparing(Slot::addsEmptyDay)
                .thenComparing(Slot::fillsEmptyDay, Comparator.reverseOrder())
                .thenComparingInt(Slot::addedTravelMinutes);
    }

    /**
     * "꼭 가기" 장소와 시작 장소는 판단하지 않고 기준 일정에 넣는다. AI 추가 장소는 기준 일정에서 빼 두었다가
     * 마지막에 넣어 본다. 그대로 두면 사용자가 고른 장소가 고르지 않은 장소에 밀려난다.
     *
     * @param dayContentIds     AI 가 준 일차별 장소
     * @param tripDays          여행 기간. AI 가 일차를 적게 줬으면 여기까지 늘려 쓴다.
     * @param missingContentIds 빠진 장소. 넣어 볼 순서대로이며 모두 {@code placesById} 에 있어야 한다.
     *                          비어 있으면 {@code dayContentIds} 를 그대로 계획한다.
     * @param extraContentIds   {@code dayContentIds} 중 AI 가 추가한 장소. 넣어 볼 순서대로다.
     */
    public static Result plan(String title,
                              List<List<String>> dayContentIds,
                              int tripDays,
                              List<String> missingContentIds,
                              List<String> extraContentIds,
                              Map<String, SchedulingPlace> placesById,
                              Map<String, String> reasonByContentId,
                              LocalDate travelDate,
                              SchedulingContext context) {
        if (missingContentIds.isEmpty()) {
            return new Result(ItineraryPlanner.plan(
                    title, dayContentIds, placesById, reasonByContentId, travelDate, context),
                    List.of(), List.of(), List.of());
        }

        int dayCount = Math.max(dayContentIds.size(), tripDays);
        List<String> readded = new ArrayList<>();
        List<String> candidates = new ArrayList<>();
        List<UnplacedPlace> unplaced = new ArrayList<>();
        for (String contentId : missingContentIds) {
            SchedulingPlace place = placesById.get(contentId);
            if (place.mustVisit() || contentId.equals(context.startContentId())) {
                readded.add(contentId);
            } else if (isClosedThroughout(place, travelDate, dayCount)) {
                unplaced.add(new UnplacedPlace(place, UnplacedReason.CLOSED));
            } else {
                candidates.add(contentId);
            }
        }
        List<String> droppedExtras = new ArrayList<>();
        List<String> extras = new ArrayList<>();
        for (String contentId : extraContentIds) {
            (isClosedThroughout(placesById.get(contentId), travelDate, dayCount) ? droppedExtras : extras)
                    .add(contentId);
        }

        // 기준 일정은 넣을 장소가 있는 만큼만 일차를 늘린다. 미리 다 늘리면 재배분하며 빈 일차가 생긴다.
        List<List<String>> baselineIds = extended(without(dayContentIds, Set.copyOf(extraContentIds)),
                Math.min(dayCount, dayContentIds.size() + readded.size()), readded);
        PlannedItinerary baseline = ItineraryPlanner.plan(
                title, baselineIds, placesById, reasonByContentId, travelDate, context);
        MissingPlacePlanner planner = new MissingPlacePlanner(
                placesById, reasonByContentId, context, dayContentIds.size());
        List<ScheduledDay> days = withEmptyDays(baseline.days(), dayCount, travelDate);

        List<String> toPlace = new ArrayList<>(candidates);
        toPlace.addAll(extras);
        if (!toPlace.isEmpty()) {
            PlannedItinerary full = ItineraryPlanner.plan(title, extended(baselineIds, dayCount, toPlace),
                    placesById, reasonByContentId, travelDate, context);
            if (planner.isNoWorse(days, full.days())) {
                readded.addAll(candidates);
                return new Result(new PlannedItinerary(
                        title, planner.withoutUnusedDays(full.days()), full.adjustments()),
                        readded, unplaced, droppedExtras);
            }
        }

        for (String contentId : candidates) {
            UnplacedReason reason = planner.insert(days, contentId, false);
            if (reason == null) {
                readded.add(contentId);
            } else {
                unplaced.add(new UnplacedPlace(placesById.get(contentId), reason));
            }
        }
        for (String contentId : extras) {
            if (planner.insert(days, contentId, true) != null) {
                droppedExtras.add(contentId);
            }
        }
        return new Result(new PlannedItinerary(title, planner.withoutUnusedDays(days), baseline.adjustments()),
                readded, unplaced, droppedExtras);
    }

    private static boolean isClosedThroughout(SchedulingPlace place, LocalDate travelDate, int dayCount) {
        return travelDate != null && IntStream.range(0, dayCount)
                .allMatch(day -> place.operatingHours().isClosedOn(travelDate.plusDays(day)));
    }

    private static List<List<String>> without(List<List<String>> days, Set<String> excluded) {
        return days.stream()
                .map(day -> day.stream().filter(contentId -> !excluded.contains(contentId)).toList())
                .toList();
    }

    /** 일차를 늘리고 마지막 일차에 장소를 붙인 사본. 배분은 플래너가 다시 정하므로 어느 일차에 붙이든 상관없다. */
    private static List<List<String>> extended(List<List<String>> days, int dayCount, List<String> appended) {
        List<List<String>> result = new ArrayList<>(days);
        while (result.size() < dayCount) {
            result.add(List.of());
        }
        if (!appended.isEmpty()) {
            List<String> last = new ArrayList<>(result.removeLast());
            last.addAll(appended);
            result.add(last);
        }
        return result;
    }

    private static List<ScheduledDay> withEmptyDays(List<ScheduledDay> days, int dayCount, LocalDate travelDate) {
        List<ScheduledDay> result = new ArrayList<>(days);
        for (int i = days.size(); i < dayCount; i++) {
            result.add(new ScheduledDay(i + 1, travelDate == null ? null : travelDate.plusDays(i),
                    List.of(), 0, 0.0, List.of()));
        }
        return result;
    }

    /** 서버가 늘린 일차 중 끝까지 쓰지 않은 것을 뒤에서부터 뺀다. 빈 일차가 있으면 웹에서 저장할 수 없다. */
    private List<ScheduledDay> withoutUnusedDays(List<ScheduledDay> days) {
        int size = days.size();
        while (size > aiDayCount && days.get(size - 1).stops().isEmpty()) {
            size--;
        }
        return days.subList(0, size);
    }

    private long emptyDays(List<ScheduledDay> days) {
        return withoutUnusedDays(days).stream().filter(day -> day.stops().isEmpty()).count();
    }

    /**
     * 전체를 다시 세운 일정이 기준 일정보다 나쁘지 않은지. 늦어진 장소, 밤 9시를 넘긴 정도, 빈 일차를 본다.
     * 일차끼리 통째로 바뀔 수 있어 밤 9시를 넘긴 정도는 일차 번호가 아니라 많이 넘긴 순서로 비교한다.
     */
    private boolean isNoWorse(List<ScheduledDay> baseline, List<ScheduledDay> full) {
        List<DayScheduler.DayLoad> before = baseline.stream().map(day -> measure(day, placesOf(day))).toList();
        List<DayScheduler.DayLoad> after = full.stream().map(day -> measure(day, placesOf(day))).toList();
        List<Integer> overBefore = minutesPastSoftEnd(before);
        List<Integer> overAfter = minutesPastSoftEnd(after);
        return isNotLater(minutesPastClosing(before), minutesPastClosing(after))
                && IntStream.range(0, overAfter.size()).allMatch(i -> overAfter.get(i) <= overBefore.get(i))
                && emptyDays(full) <= emptyDays(baseline);
    }

    /** 운영시간을 넘기는 장소가 새로 생기지 않고, 이미 넘긴 장소도 더 늦어지지 않는지. */
    private static boolean isNotLater(Map<String, Integer> before, Map<String, Integer> after) {
        return after.entrySet().stream()
                .allMatch(late -> late.getValue() <= before.getOrDefault(late.getKey(), 0));
    }

    private static Map<String, Integer> minutesPastClosing(List<DayScheduler.DayLoad> days) {
        Map<String, Integer> result = new HashMap<>();
        days.forEach(day -> result.putAll(day.minutesPastClosing()));
        return result;
    }

    private static List<Integer> minutesPastSoftEnd(List<DayScheduler.DayLoad> days) {
        return days.stream()
                .map(day -> Math.max(0, day.endMinute() - DAY_SOFT_END_MINUTE))
                .sorted(Comparator.reverseOrder())
                .toList();
    }

    /**
     * 여는 날의 모든 자리에 넣어 보고 가장 나은 자리에 끼워 넣는다. 다른 장소의 일차와 순서는 바꾸지 않는다.
     *
     * @return 넣었으면 null. 넣을 자리가 없으면 가장 많은 조건을 통과한 자리가 걸린 이유.
     */
    private UnplacedReason insert(List<ScheduledDay> days, String contentId, boolean extra) {
        SchedulingPlace place = placesById.get(contentId);
        Slot best = null;
        UnplacedReason closest = UnplacedReason.OUT_OF_HOURS;
        for (int i = 0; i < days.size(); i++) {
            ScheduledDay day = days.get(i);
            if (place.operatingHours().isClosedOn(day.date())) {
                continue;
            }
            List<SchedulingPlace> current = placesOf(day);
            DayScheduler.DayLoad before = measure(day, current);
            boolean startsHere = !current.isEmpty()
                    && current.getFirst().contentId().equals(context.startContentId());
            for (int position = startsHere ? 1 : 0; position <= current.size(); position++) {
                List<SchedulingPlace> ordered = new ArrayList<>(current);
                ordered.add(position, place);
                UnplacedReason reason = reasonToReject(contentId, before, measure(day, ordered));
                if (reason != null) {
                    // 상수가 확인 순서대로라, 뒤의 이유일수록 앞의 조건은 모두 통과한 자리다.
                    closest = reason.compareTo(closest) > 0 ? reason : closest;
                    continue;
                }
                Slot slot = slot(days, i, ordered);
                // 사용자가 고르지 않은 장소 때문에 빈 일차를 늘리지는 않는다.
                if (!(extra && slot.addsEmptyDay()) && (best == null || Slot.PREFERENCE.compare(slot, best) < 0)) {
                    best = slot;
                }
            }
        }
        if (best == null) {
            return closest;
        }
        days.set(best.dayPosition(), best.rebuilt());
        return null;
    }

    private static UnplacedReason reasonToReject(String contentId, DayScheduler.DayLoad before,
                                                 DayScheduler.DayLoad after) {
        if (after.minutesPastClosing().containsKey(contentId)) {
            return UnplacedReason.OUT_OF_HOURS;
        }
        if (!isNotLater(before.minutesPastClosing(), after.minutesPastClosing())) {
            return UnplacedReason.CONFLICT;
        }
        return after.endMinute() > Math.max(DAY_SOFT_END_MINUTE, before.endMinute()) ? UnplacedReason.NO_TIME : null;
    }

    private Slot slot(List<ScheduledDay> days, int dayPosition, List<SchedulingPlace> ordered) {
        ScheduledDay day = days.get(dayPosition);
        ScheduledDay rebuilt = rebuild(day, ordered);
        List<ScheduledDay> changed = new ArrayList<>(days);
        changed.set(dayPosition, rebuilt);
        return new Slot(dayPosition, rebuilt, emptyDays(changed) > emptyDays(days), day.stops().isEmpty(),
                rebuilt.totalTravelMinutes() - day.totalTravelMinutes());
    }

    /** 순서를 다시 찾지 않고 그대로 시각만 매긴다. 다시 찾으면 확인한 자리와 다른 일정이 나올 수 있다. */
    private ScheduledDay rebuild(ScheduledDay day, List<SchedulingPlace> ordered) {
        Set<String> closed = ordered.stream()
                .filter(place -> place.operatingHours().isClosedOn(day.date()))
                .map(SchedulingPlace::contentId)
                .collect(Collectors.toSet());
        return ItineraryPlanner.withClosedNotes(
                DayScheduler.build(day.dayIndex(), day.date(), ordered, reasonByContentId, context), closed);
    }

    private List<SchedulingPlace> placesOf(ScheduledDay day) {
        return day.stops().stream().map(stop -> placesById.get(stop.contentId())).toList();
    }

    private DayScheduler.DayLoad measure(ScheduledDay day, List<SchedulingPlace> ordered) {
        return DayScheduler.measure(day.dayIndex(), ordered, context);
    }
}
