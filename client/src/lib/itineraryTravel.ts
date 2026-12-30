import {
  formatDistanceKm,
  formatTravelMinutes,
  minutesToTime,
  timeToMinutes,
} from "@/lib/itinerary";
import type { Day, Item, TravelMode } from "@/types/itinerary";
import type { ItineraryMapDay, RouteSegment } from "@/types/map";

const LAST_MINUTE = 24 * 60 - 1;
// "12:00까지 대기"처럼 방문 시각을 전제로 한 메모. 휴무처럼 날짜만 보는 메모에는
// 시각이 없다.
const TIME_IN_NOTE = /\d{1,2}:\d{2}/;
// 이동 수단이 남지 않은 옛 일정은 대중교통으로 짠 날도 자동차로 읽힌다. 서버 합계가
// 길찾기보다 이만큼 길면 자동차 시간이 아니다. 짧은 길은 몇 분 차이로도 2배가 되므로
// 차이(분)도 함께 본다.
const OTHER_MODE_RATIO = 2;
const OTHER_MODE_GAP = 10;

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

const sumOf = (values: number[]) =>
  values.reduce((sum, value) => sum + value, 0);

/** 앞 장소가 끝나고 다음 장소가 시작할 때까지(분). 자정에 잘린 시각은 간격을 말해 주지 않는다. */
function gapBetween(from: Item, to: Item): number | null {
  const end = timeToMinutes(from.endTime);
  const start = timeToMinutes(to.startTime);
  if (end === null || start === null || start >= LAST_MINUTE) return null;
  return start >= end ? start - end : null;
}

/**
 * 간격이 모두 이동 시간인지. 서버와 웹이 쓰는 길찾기가 달라 같은 길도 조금 다르므로 3할까지
 * 봐준다. 짧은 길은 몇 분 차이로도 넘고 긴 길은 대기까지 덮으므로 3분에서 15분 사이로 둔다.
 */
const hasNoWaiting = (gap: number, road: number): boolean =>
  gap <= road + roadSlack(road);
const roadSlack = (road: number) => Math.min(15, Math.max(3, road * 0.3));

/**
 * 고쳐서 자동차 시간을 넣은 채 저장한 대중교통 날인지. 저장하면 excludesTravel이 사라지지만,
 * 고친 날은 합계가 비고 바꾼 곳부터 끝까지 자동차 시간으로 이어진다. 앱은 합계를
 * 보내지 않아 대중교통 시각 그대로 합계만 비므로 마지막 구간이 자동차 시간인지 본다.
 */
export function isSavedWithCarTimes(
  day: Day,
  mapDay: ItineraryMapDay | undefined,
): boolean {
  const { items, totalTravelMinutes } = day;
  const last = items.length - 1;
  if (last < 1 || typeof totalTravelMinutes === "number") return false;
  const leg = legTo(day, mapDay, last);
  const gap = gapBetween(items[last - 1], items[last]);
  if (!leg || gap === null) return false;
  const road = minutesOf(leg);
  return Math.abs(gap - road) <= roadSlack(road);
}

/** 구간의 합이 total이 되게 비율로 맞춘다. 어느 구간도 1분보다 짧거나 max보다 길지 않다. */
function fitTo(
  total: number,
  legs: { minutes: number; max: number }[],
): number[] {
  const clamp = (minutes: number, max: number) =>
    Math.min(max, Math.max(1, minutes));
  const weights = legs.map(({ minutes }) => Math.max(1, minutes));
  const ratio = total / sumOf(weights);
  const fitted = legs.map(({ max }, i) =>
    clamp(Math.round(weights[i] * ratio), max),
  );
  // 반올림으로 남거나 모자란 만큼은 티가 덜 나게 긴 구간부터 준다.
  const longestFirst = fitted
    .map((_, index) => index)
    .sort((a, b) => fitted[b] - fitted[a]);
  let rest = total - sumOf(fitted);
  for (const index of longestFirst) {
    const next = clamp(fitted[index] + rest, legs[index].max);
    rest -= next - fitted[index];
    fitted[index] = next;
  }
  return fitted;
}

interface Leg {
  minutes: number;
  // 시각표의 간격. 이동 시간은 이보다 길 수 없다.
  max: number;
  // 간격이 곧 이동 시간인지.
  isSure: boolean;
}

/**
 * 구간의 합을 서버 합계에 맞춘다. 확실한 구간은 시각표의 간격 그대로 두고 남은 합계를
 * 나머지에 나눈다. 그렇게 나눌 수 없으면 0분이 아닌 구간 모두에 나눈다.
 */
function settle(total: number, legs: Leg[]): number[] {
  const share = (rest: number, isShared: (leg: Leg) => boolean) => {
    const shared = fitTo(rest, legs.filter(isShared)).values();
    return legs.map((leg) =>
      isShared(leg) ? (shared.next().value ?? leg.minutes) : leg.minutes,
    );
  };
  const unsure = legs.filter((leg) => !leg.isSure);
  const rest =
    total - sumOf(legs.filter((leg) => leg.isSure).map((leg) => leg.minutes));
  if (
    unsure.length > 0 &&
    rest >= unsure.length &&
    rest <= sumOf(unsure.map((leg) => leg.max))
  ) {
    return share(rest, (leg) => !leg.isSure);
  }
  const canShareAll = total >= legs.filter((leg) => leg.max > 0).length;
  return canShareAll
    ? share(total, (leg) => leg.max > 0)
    : legs.map((leg) => leg.minutes);
}

/** 모든 구간의 길찾기 시간(분). 하나라도 모르면 null이다. */
function allRoadMinutes(
  day: Day,
  mapDay: ItineraryMapDay | undefined,
): number[] | null {
  const roads = day.items
    .slice(1)
    .map((_, i) => legTo(day, mapDay, i + 1))
    .filter((leg) => leg !== null);
  return roads.length === day.items.length - 1 ? roads.map(minutesOf) : null;
}

/**
 * 서버 합계를 자동차 시간으로 볼 수 없는 날이면 대신 보일 길찾기 시간들, 아니면 null이다.
 * "차로 1시간 35분"처럼 틀린 말이 되지 않게 보이는 값만 바꾼다. 저장할 합계는 그대로다.
 * 이동 수단을 알면 짐작하지 않는다.
 */
function otherModeRoads(
  day: Day,
  mapDay: ItineraryMapDay | undefined,
  travelMode: TravelMode | undefined,
): number[] | null {
  if (travelMode) return null;
  const total = day.totalTravelMinutes;
  const roads = allRoadMinutes(day, mapDay);
  if (!roads?.length || typeof total !== "number") return null;
  const road = sumOf(roads);
  return total > road * OTHER_MODE_RATIO && total - road > OTHER_MODE_GAP
    ? roads
    : null;
}

/**
 * 자동차로 items[i]에서 items[i + 1]까지 걸리는 시간(분). 서버가 시각을 매길 때와 웹이 지도에
 * 길을 그릴 때 쓰는 길찾기는 서로 달라 시간이 다르다. 보이는 시간은 시각표와 맞고, 더하면
 * 하루 합계가 되어야 하므로 길찾기 시간을 그대로 쓰지 않는다. 모르면 null이다.
 * travelMode는 이동 수단이 남지 않은 옛 일정이면 비운다.
 */
export function legMinutes(
  day: Day,
  mapDay: ItineraryMapDay | undefined,
  travelMode?: TravelMode,
): (number | null)[] {
  const otherMode = otherModeRoads(day, mapDay, travelMode);
  if (otherMode) return otherMode;
  const { items, totalTravelMinutes: total } = day;
  const gaps = items.slice(1).map((item, i) => gapBetween(items[i], item));
  const known = gaps.filter((gap) => gap !== null);
  if (known.length === gaps.length && sumOf(known) === total) return gaps;

  // 서버 합계가 없으면 이 구간들을 더한 것이 하루 합계다(travelTotals).
  const isSelfTotaled =
    typeof total !== "number" || items.some((item) => item.excludesTravel);
  const legs = gaps.map((gap, i): Leg | null => {
    const leg = legTo(day, mapDay, i + 1);
    // 길을 모르면 간격에 대기가 섞였는지 알 수 없다.
    if (!leg) return null;
    const road = minutesOf(leg);
    // 이동 시간을 넣지 못한 채 저장된 구간도 0분이다. 합계를 채운 뒤에도 알아보게, 바로
    // 옆이 아니거나 다른 간격만으로 합계가 안 되면 모르는 것으로 본다.
    const isUnknown =
      gap === null ||
      (gap === 0 && (isSelfTotaled || road > 3 || total > sumOf(known)));
    if (isUnknown || items[i + 1].excludesTravel) {
      return { minutes: road, max: Number.POSITIVE_INFINITY, isSure: false };
    }
    const isSure = hasNoWaiting(gap, road);
    return { minutes: isSure ? gap : road, max: gap, isSure };
  });
  const found = legs.filter((leg) => leg !== null);
  return isSelfTotaled || found.length < legs.length
    ? legs.map((leg) => leg?.minutes ?? null)
    : settle(total, found);
}

/** 모든 구간을 알 때의 이동 합계. 저장할 때도 쓰므로 개장을 기다리는 시간은 넣지 않는다. */
function travelTotals(day: Day, mapDay: ItineraryMapDay | undefined) {
  const roads = day.items.slice(1).map((_, i) => legTo(day, mapDay, i + 1));
  const known = roads.filter((leg) => leg !== null);
  if (known.length < roads.length) return null;
  const meters = sumOf(known.map((leg) => leg.distanceMeters));
  return {
    totalTravelMinutes: sumOf(
      legMinutes(day, mapDay).map((minutes) => minutes ?? 0),
    ),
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

/**
 * 하루의 이동 거리. 자동차는 구간과 같은 길찾기 값이 먼저고, 없으면 서버 값이다. 길찾기는
 * 자동차 것뿐이라 대중교통은 늘 서버 값이다.
 */
export function dayTravelKm(
  day: Day,
  travelMode: TravelMode | undefined,
  mapDay: ItineraryMapDay | null | undefined,
): number | null {
  return travelMode !== "TRANSIT" && mapDay?.route
    ? mapDay.route.totalDistanceMeters / 1000
    : (day.totalTravelKm ?? null);
}

/** 화면에 보일 하루의 이동 시간(분). 구간(legMinutes)을 더한 값과 같다. 모르면 null이다. */
export function dayTravelMinutes(
  day: Day,
  travelMode: TravelMode | undefined,
  mapDay: ItineraryMapDay | null | undefined,
): number | null {
  const otherMode = otherModeRoads(day, mapDay ?? undefined, travelMode);
  return otherMode ? sumOf(otherMode) : (day.totalTravelMinutes ?? null);
}

/** 하루 합계가 없을 때 아는 구간만 더한 시간. 시간표의 구간과 같은 시간을 쓴다. */
function knownRoadMinutes(day: Day, mapDay: ItineraryMapDay): number | null {
  if (!mapDay.route) return null;
  const legs = legMinutes(day, mapDay);
  const numberAt = (index: number) => mapDay.points[index]?.number ?? index + 1;
  return sumOf(
    mapDay.route.segments.map((segment, i) => {
      const isNext = numberAt(i + 1) === numberAt(i) + 1;
      return (isNext ? legs[numberAt(i) - 1] : null) ?? minutesOf(segment);
    }),
  );
}

/**
 * 한 날의 이동 합계 "34분 · 27.6km". 시간은 시각표를 매긴 합계가 먼저다
 * (dayTravelMinutes). day는 withTravel을 거친 날이어야 구간과 맞는다. 보일 것이 없으면 null이다.
 */
export function dayTravelLabel(
  day: Day,
  travelMode: TravelMode | undefined,
  mapDay?: ItineraryMapDay | null,
): string | null {
  const minutes =
    dayTravelMinutes(day, travelMode, mapDay) ??
    (travelMode !== "TRANSIT" && mapDay ? knownRoadMinutes(day, mapDay) : null);
  const label = [
    formatTravelMinutes(minutes),
    formatDistanceKm(dayTravelKm(day, travelMode, mapDay)),
  ]
    .filter(Boolean)
    .join(" · ");
  return label || null;
}
