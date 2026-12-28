import { minutesToTime, timeToMinutes } from "@/lib/itinerary";
import type { Day, Item, TravelMode } from "@/types/itinerary";
import type { ItineraryMapDay, RouteSegment } from "@/types/map";

const LAST_MINUTE = 24 * 60 - 1;
// "12:00까지 대기"처럼 방문 시각을 전제로 한 메모. 휴무처럼 날짜만 보는 메모에는
// 시각이 없다.
const TIME_IN_NOTE = /\d{1,2}:\d{2}/;

/** 하루를 넘으면 23:59에서 멈춘다. */
export const clock = (minutes: number) =>
  minutesToTime(Math.min(minutes, LAST_MINUTE));

/** 시각을 바꾼다. 시각이 달라지면 시각을 말하는 메모는 틀린 말이 되어 지운다. */
export function withTimes(
  item: Item,
  startTime: string,
  endTime: Item["endTime"],
): Item {
  if (startTime === item.startTime && endTime === item.endTime) return item;
  return {
    ...item,
    startTime,
    endTime,
    notes: item.notes?.filter((note) => !TIME_IN_NOTE.test(note)),
  };
}

const minutesOf = ({ durationSeconds }: RouteSegment) =>
  Math.round(durationSeconds / 60);

/** items[index]로 오는 길. 순서를 바꾸기 전에 찾은 길이거나 모르는 구간이면 null이다. */
function legTo(
  { items }: Day,
  mapDay: ItineraryMapDay | undefined,
  index: number,
): RouteSegment | null {
  const from = items[index - 1];
  if (!from || !mapDay?.route) return null;
  const { points, route } = mapDay;
  const at = points.findIndex(
    (point, i) =>
      (point.number ?? i + 1) === index && point.contentId === from.contentId,
  );
  const next = points[at + 1];
  const isNext =
    at >= 0 &&
    next?.contentId === items[index].contentId &&
    (next.number ?? at + 2) === index + 1;
  return isNext ? (route.segments[at] ?? null) : null;
}

/** 고친 뒤로 이동 시간을 넣지 못한 구간이 있는지. */
export const hasUnknownTravel = (
  day: Day,
  mapDay: ItineraryMapDay | undefined,
): boolean =>
  day.items.some(
    (item, index) =>
      index > 0 && item.excludesTravel && !legTo(day, mapDay, index),
  );

/** 모든 구간을 알 때의 이동 합계. */
function travelTotals(day: Day, mapDay: ItineraryMapDay | undefined) {
  const legs = day.items.slice(1).map((_, i) => legTo(day, mapDay, i + 1));
  const known = legs.filter((leg) => leg !== null);
  if (known.length < legs.length) return null;
  const meters = known.reduce((sum, leg) => sum + leg.distanceMeters, 0);
  return {
    totalTravelMinutes: known.reduce((sum, leg) => sum + minutesOf(leg), 0),
    totalTravelKm: Math.round(meters / 10) / 100,
  };
}

// 고친 날과 앱에서 저장한 날에는 이동 합계가 없다. 길찾기는 자동차 것뿐이라 대중교통
// 안의 합계로는 쓸 수 없다.
const lacksTotals = (
  { items, totalTravelMinutes }: Day,
  travelMode: TravelMode,
): boolean =>
  travelMode === "CAR" &&
  items.length > 1 &&
  typeof totalTravelMinutes !== "number";

/** 길을 알아야 시각이나 이동 합계를 채울 수 있는 날인지. */
export const needsRoute = (day: Day, travelMode: TravelMode = "CAR"): boolean =>
  hasUnknownTravel(day, undefined) || lacksTotals(day, travelMode);

/**
 * 고친 날의 시각에 이동 시간을 넣고, 비어 있는 이동 합계를 채운다. 시간표의 구간과 같은
 * 길을 쓰므로 보이는 이동 시간과 시각이 맞는다. 길은 순서를 바꾼 뒤 늦게 오므로, 고친 값을
 * 덮어쓰지 않고 보이거나 저장할 때마다 계산한다. 모르는 구간은 0분으로 두고, 서버가 준
 * 시각은 건드리지 않는다.
 */
export function withTravel(
  day: Day,
  mapDay: ItineraryMapDay | undefined,
  travelMode: TravelMode = "CAR",
): Day {
  const totals = lacksTotals(day, travelMode)
    ? travelTotals(day, mapDay)
    : null;
  if (!totals && !hasUnknownTravel(day, undefined)) return day;
  let delay = 0;
  const items = day.items.map((item, index) => {
    const start = timeToMinutes(item.startTime);
    const end = timeToMinutes(item.endTime);
    if (!item.excludesTravel || start === null) return item;
    const leg = legTo(day, mapDay, index);
    delay += leg ? minutesOf(leg) : 0;
    return withTimes(
      item,
      clock(start + delay),
      // 앱은 끝나는 시각만 자정을 넘기면 그것만 비운다.
      end === null ? item.endTime : clock(end + delay),
    );
  });
  return { ...day, items, ...totals };
}

/**
 * 이동 시간을 넣지 못한 채 저장된 날을 알아본다. 고친 날은 이동 합계가 비어 있고, 이동
 * 시간이 빠진 곳은 앞 장소가 끝나는 시각에 바로 시작한다.
 */
export function markStayOnly(days: Day[]): Day[] {
  return days.map((day) => {
    const { items, totalTravelMinutes } = day;
    if (typeof totalTravelMinutes === "number") return day;
    // 이동 시간이 든 곳 뒤로 이어 붙은 것만 고친다. 앞을 미루면 뒤와 겹친다.
    const lastGap = items.findLastIndex(
      ({ startTime }, index) =>
        index === 0 || (startTime && startTime !== items[index - 1].endTime),
    );
    // 앱은 자정을 넘긴 곳의 시각을 비운다. 거기에는 넣을 시각이 없다.
    const isStayOnly = ({ startTime }: Item, index: number) =>
      index > lastGap && Boolean(startTime);
    if (!items.some((item, index) => isStayOnly(item, index))) return day;
    return {
      ...day,
      items: items.map((item, index) =>
        isStayOnly(item, index) ? { ...item, excludesTravel: true } : item,
      ),
    };
  });
}
