package travel_agency.pick_trip.domain.itinerary.scheduling;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Predicate;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import java.util.stream.Stream;

/**
 * AI 가 빠뜨린 장소를 다시 넣어 일정을 세우고, 넣을 수 없는 장소는 이유를 붙여 돌려준다.
 * 여행 기간 내내 휴무인 장소는 AI 가 넣었어도 빠뜨린 장소와 똑같이 뺀다.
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
    /** 비어도 남기는 일차 수. 이보다 뒤의 일차가 비면 뺀다. */
    private final int keptDayCount;

    private MissingPlacePlanner(Map<String, SchedulingPlace> placesById, Map<String, String> reasonByContentId,
                                SchedulingContext context, int keptDayCount) {
        this.placesById = placesById;
        this.reasonByContentId = reasonByContentId;
        this.context = context;
        this.keptDayCount = keptDayCount;
    }

    /**
     * @param planned       최종 일정
     * @param readded       다시 넣은 장소 id
     * @param unplaced      넣지 못한 장소. 내내 휴무인 장소가 먼저고, 나머지는 넣어 본 순서대로다.
     * @param droppedExtras 휴무이거나 고른 장소에 밀려 뺀 AI 추가 장소 id. 사용자가 고르지 않았으므로 알리지 않는다.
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

    /** 빈 일차로 옮겨 올 장소와, 옮긴 뒤의 두 일차. */
    private record Pull(int from, ScheduledDay remaining, SchedulingPlace place, boolean late) {

        /** 원래 일차를 비우지 않고, 폐장 시각을 넘기지 않고, 남은 이동이 짧은 쪽을 고른다. */
        static final Comparator<Pull> PREFERENCE =
                Comparator.comparing((Pull pull) -> pull.remaining().stops().isEmpty())
                        .thenComparing(Pull::late)
                        .thenComparingInt(pull -> pull.remaining().totalTravelMinutes());
    }

    /**
     * "꼭 가기" 장소와 시작 장소는 판단하지 않고 기준 일정에 넣는다. AI 추가 장소는 기준 일정에서 빼 두었다가
     * 마지막에 넣어 본다. 그대로 두면 사용자가 고른 장소가 고르지 않은 장소에 밀려난다.
     *
     * <p>내내 휴무인 장소는 뺀다. 다만 고른 장소가 모두 휴무면 모두 남기고, 빼면 고른 장소가 하나도 없거나 채울 수 없는
     * 빈 일차가 생길 때는 필요한 만큼만 남긴다. 남긴 장소에는 휴무 안내가 붙는다.
     *
     * @param dayContentIds     AI 가 준 일차별 장소
     * @param tripDays          여행 기간. AI 가 일차를 적게 줬으면 여기까지 늘려 쓴다.
     * @param missingContentIds 빠진 장소. 넣어 볼 순서대로이며 모두 {@code placesById} 에 있어야 한다.
     *                          빠진 장소도 내내 휴무인 장소도 없으면 {@code dayContentIds} 를 그대로 계획한다.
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
        int dayCount = Math.max(dayContentIds.size(), tripDays);
        Predicate<String> neverOpen = contentId ->
                isClosedThroughout(placesById.get(contentId), travelDate, dayCount, context);
        List<String> picks = Stream.concat(missingContentIds.stream(), dayContentIds.stream().flatMap(List::stream))
                .filter(contentId -> placesById.get(contentId) != null && !extraContentIds.contains(contentId))
                .distinct().toList();
        boolean allClosed = picks.stream().allMatch(neverOpen);
        List<String> closedPicks = allClosed ? List.of() : picks.stream().filter(neverOpen).toList();
        // 뺄 장소. 남겨야 하면 앞에서부터 꺼내 되돌리므로 고른 장소를 앞에 둔다.
        List<String> closed = new ArrayList<>(closedPicks);
        extraContentIds.stream().filter(neverOpen).forEach(closed::add);
        if (missingContentIds.isEmpty() && closed.isEmpty()) {
            return new Result(ItineraryPlanner.plan(
                    title, dayContentIds, placesById, reasonByContentId, travelDate, context),
                    List.of(), List.of(), List.of());
        }

        List<String> readded = new ArrayList<>();
        List<String> candidates = new ArrayList<>();
        for (String contentId : missingContentIds) {
            if (allClosed || isRequired(placesById.get(contentId), context)) {
                readded.add(contentId);
            } else if (!closedPicks.contains(contentId)) {
                candidates.add(contentId);
            }
        }
        List<String> extras = extraContentIds.stream().filter(neverOpen.negate()).toList();

        // 기준 일정은 넣을 장소가 있는 만큼만 일차를 늘린다. 미리 다 늘리면 재배분하며 빈 일차가 생긴다.
        Set<String> excluded = new HashSet<>(closed);
        excluded.addAll(extras);
        List<List<String>> baselineIds = extended(without(dayContentIds, excluded),
                Math.min(dayCount, dayContentIds.size() + readded.size()), readded);
        PlannedItinerary baseline = ItineraryPlanner.plan(
                title, baselineIds, placesById, reasonByContentId, travelDate, context);
        // 장소를 뺐으면 AI 가 준 일차라도 뒤에서부터 비면 뺀다.
        MissingPlacePlanner planner = new MissingPlacePlanner(
                placesById, reasonByContentId, context, closed.isEmpty() ? dayContentIds.size() : 0);
        List<ScheduledDay> days = withEmptyDays(baseline.days(), dayCount, travelDate);
        List<String> adjustments = new ArrayList<>(baseline.adjustments());
        List<UnplacedPlace> unplaced = new ArrayList<>();
        List<String> droppedExtras = new ArrayList<>();

        List<String> toPlace = Stream.concat(candidates.stream(), extras.stream()).toList();
        PlannedItinerary full = toPlace.isEmpty() ? null : ItineraryPlanner.plan(
                title, extended(baselineIds, dayCount, toPlace), placesById, reasonByContentId, travelDate, context);
        if (full != null && planner.isNoWorse(days, full.days())) {
            days = new ArrayList<>(full.days());
            adjustments = new ArrayList<>(full.adjustments());
            readded.addAll(candidates);
        } else {
            for (String contentId : candidates) {
                UnplacedReason reason = planner.insert(days, contentId, false);
                if (reason == null) {
                    readded.add(contentId);
                } else {
                    unplaced.add(new UnplacedPlace(placesById.get(contentId), reason));
                }
            }
            if (!closedPicks.isEmpty() && usedDayCount(days) == 0) {
                // 여는 장소가 하나도 들어가지 못했다. 고른 장소가 없는 일정이 되지 않게 휴무인 장소를 남긴다.
                planner.restoreClosed(days, 0, closed);
            }
            for (String contentId : extras) {
                if (planner.insert(days, contentId, true) != null) {
                    droppedExtras.add(contentId);
                }
            }
        }

        if (!closed.isEmpty()) {
            planner.fillEmptyDays(days, closed, adjustments);
        }
        // closed 에 남아 있으면 끝내 뺀 장소고, 없으면 되돌린 장소다.
        missingContentIds.stream().filter(contentId -> closedPicks.contains(contentId) && !closed.contains(contentId))
                .forEach(readded::add);
        unplaced.addAll(0, closedPicks.stream().filter(closed::contains)
                .map(contentId -> new UnplacedPlace(placesById.get(contentId), UnplacedReason.CLOSED)).toList());
        droppedExtras.addAll(0, extraContentIds.stream().filter(closed::contains).toList());
        return new Result(new PlannedItinerary(title, planner.withoutUnusedDays(days), adjustments),
                readded, unplaced, droppedExtras);
    }

    /** 휴무이거나 늦어져도 일정에 넣는 장소인지. */
    private static boolean isRequired(SchedulingPlace place, SchedulingContext context) {
        return place.mustVisit() || place.contentId().equals(context.startContentId());
    }

    /** 여행 날짜를 알고 여행 기간 내내 휴무라 일정에서 뺄 장소인지. */
    private static boolean isClosedThroughout(SchedulingPlace place, LocalDate travelDate, int dayCount,
                                              SchedulingContext context) {
        return travelDate != null && !isRequired(place, context) && IntStream.range(0, dayCount)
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

    /** {@link #keptDayCount} 를 넘는 일차 중 쓰지 않은 것을 뒤에서부터 뺀다. 빈 일차가 있으면 웹에서 저장할 수 없다. */
    private List<ScheduledDay> withoutUnusedDays(List<ScheduledDay> days) {
        // 장소가 하나도 없어도 일차가 없는 일정은 만들지 않는다.
        return days.subList(0, Math.max(1, trimmedDayCount(days)));
    }

    private int trimmedDayCount(List<ScheduledDay> days) {
        return Math.max(usedDayCount(days), Math.min(keptDayCount, days.size()));
    }

    private static long visitDays(List<ScheduledDay> days) {
        return days.stream().filter(day -> !day.stops().isEmpty()).count();
    }

    private long emptyDays(List<ScheduledDay> days) {
        return trimmedDayCount(days) - visitDays(days);
    }

    /**
     * 전체를 다시 세운 일정이 기준 일정보다 나쁘지 않은지. 늦어진 장소, 밤 9시를 넘긴 정도, 빈 일차와 쓰는 일차 수를 본다.
     * 일차끼리 통째로 바뀔 수 있어 밤 9시를 넘긴 정도는 일차 번호가 아니라 많이 넘긴 순서로 비교한다.
     */
    private boolean isNoWorse(List<ScheduledDay> baseline, List<ScheduledDay> full) {
        List<DayScheduler.DayLoad> before = baseline.stream().map(day -> measure(day, placesOf(day))).toList();
        List<DayScheduler.DayLoad> after = full.stream().map(day -> measure(day, placesOf(day))).toList();
        List<Integer> overBefore = minutesPastSoftEnd(before);
        List<Integer> overAfter = minutesPastSoftEnd(after);
        return isNotLater(minutesPastClosing(before), minutesPastClosing(after))
                && IntStream.range(0, overAfter.size()).allMatch(i -> overAfter.get(i) <= overBefore.get(i))
                && emptyDays(full) <= emptyDays(baseline)
                && visitDays(full) >= visitDays(baseline);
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
        if (ordered.isEmpty()) {
            return new ScheduledDay(day.dayIndex(), day.date(), List.of(), 0, 0.0, List.of());
        }
        Set<String> closed = ordered.stream()
                .filter(place -> place.operatingHours().isClosedOn(day.date()))
                .map(SchedulingPlace::contentId)
                .collect(Collectors.toSet());
        return ItineraryPlanner.withClosedNotes(
                DayScheduler.build(day.dayIndex(), day.date(), ordered, reasonByContentId, context), closed);
    }

    /**
     * 휴무인 장소를 뺀 뒤 앞이나 가운데에 남은 빈 일차를 채운다. 그날 여는 다른 장소를 옮겨 오고, 옮길 장소가 없으면
     * 뺀 장소를 되돌린다. 일차를 줄여 메우면 여는 날이 있는 장소가 쉬는 날로 밀린다.
     */
    private void fillEmptyDays(List<ScheduledDay> days, List<String> closed, List<String> adjustments) {
        for (int i = 0; i < usedDayCount(days); i++) {
            if (days.get(i).stops().isEmpty() && !pullPlaceInto(days, i, adjustments) && !closed.isEmpty()) {
                restoreClosed(days, i, closed);
            }
        }
    }

    /** 뺄 장소 하나를 {@code closed} 에서 꺼내 빈 일차에 휴무 안내와 함께 넣는다. */
    private void restoreClosed(List<ScheduledDay> days, int target, List<String> closed) {
        days.set(target, rebuild(days.get(target), List.of(placesById.get(closed.removeFirst()))));
    }

    /**
     * 빈 일차에 그날 여는 장소 하나를 옮겨 온다. 옮겨도 빈 일차가 남지 않게, 다른 장소가 함께 있는 일차나 비면 잘라 낼
     * 맨 뒤 일차에서만 옮긴다.
     *
     * @param adjustments 휴무일을 피해 옮겼다는 안내. 여기서 다시 옮긴 장소의 안내는 맞지 않으므로 지운다.
     */
    private boolean pullPlaceInto(List<ScheduledDay> days, int target, List<String> adjustments) {
        int last = usedDayCount(days) - 1;
        ScheduledDay empty = days.get(target);
        Pull best = null;
        for (int from = 0; from <= last; from++) {
            List<SchedulingPlace> current = placesOf(days.get(from));
            if (current.size() == 1 && from != last) {
                continue;
            }
            for (SchedulingPlace place : current) {
                boolean start = place.contentId().equals(context.startContentId());
                if (place.operatingHours().isClosedOn(empty.date()) || (start && from < target)) {
                    continue;
                }
                List<SchedulingPlace> others = current.stream().filter(other -> other != place).toList();
                Pull pull = new Pull(from, rebuild(days.get(from), others), place,
                        !measure(empty, List.of(place)).minutesPastClosing().isEmpty());
                if (best == null || Pull.PREFERENCE.compare(pull, best) < 0) {
                    best = pull;
                }
            }
        }
        if (best == null) {
            return false;
        }
        SchedulingPlace moved = best.place();
        days.set(best.from(), best.remaining());
        days.set(target, rebuild(empty, List.of(moved)));
        adjustments.removeIf(notice -> ItineraryPlanner.isMoveNoticeOf(notice, moved));
        return true;
    }

    /** 마지막으로 장소가 있는 일차까지의 일차 수. */
    private static int usedDayCount(List<ScheduledDay> days) {
        int size = days.size();
        while (size > 0 && days.get(size - 1).stops().isEmpty()) {
            size--;
        }
        return size;
    }

    private List<SchedulingPlace> placesOf(ScheduledDay day) {
        return day.stops().stream().map(stop -> placesById.get(stop.contentId())).toList();
    }

    private DayScheduler.DayLoad measure(ScheduledDay day, List<SchedulingPlace> ordered) {
        return DayScheduler.measure(day.dayIndex(), ordered, context);
    }
}
