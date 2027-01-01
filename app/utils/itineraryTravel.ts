import type {
  ItineraryStop,
  ItineraryVariant,
  ServerSchedule,
  TravelMode,
  VariantMetrics,
} from '../types/itinerary';
import type { DayRoute } from '../types/route';
import { parseTimeToMinutes } from './tripDate';

// 이동 시간 계산은 웹(client/src/lib/itineraryTravel.ts)과 같다. 같은 일정이 웹과 앱에서 같은
// 분으로 보여야 하므로 한쪽만 고치지 않는다.

const LAST_MINUTE = 24 * 60 - 1;
// 이동 수단이 남지 않은 옛 일정은 대중교통으로 짠 날도 자동차로 읽힌다. 서버 합계가 길찾기보다
// 이만큼 길면 자동차 시간이 아니다. 짧은 길은 몇 분 차이로도 2배가 되므로 차이(분)도 함께 본다.
const OTHER_MODE_RATIO = 2;
const OTHER_MODE_GAP = 10;

// 하루의 앞에서부터 장소와 순서, 시각이 모두 서버가 준 그대로인 곳의 수. 순서를 바꿨다 되돌리면
// 시각이 자동차 시간으로 다시 매겨지므로 순서만 봐서는 안 된다.
export function countUnchanged(dayStops: ItineraryStop[], sourceStops: ItineraryStop[]): number {
  const firstChanged = dayStops.findIndex((stop, i) => {
    const source = sourceStops[i];
    return (
      stop.contentId !== source?.contentId ||
      stop.startTime !== source.startTime ||
      stop.endTime !== source.endTime
    );
  });
  return firstChanged === -1 ? dayStops.length : firstChanged;
}

// 하루 전체가 서버가 준 그대로인지. 이때만 서버의 하루 합계가 맞는다.
export function isDayUnchanged(dayStops: ItineraryStop[], sourceStops: ItineraryStop[]): boolean {
  return (
    dayStops.length === sourceStops.length &&
    countUnchanged(dayStops, sourceStops) === dayStops.length
  );
}

const sumOf = (values: number[]) => values.reduce((sum, value) => sum + value, 0);

// 이어진 두 장소 사이의 길찾기 시간(분). 길을 아직 못 받았거나 직선거리만 알면 null이다.
function roadBetween(
  from: ItineraryStop,
  to: ItineraryStop,
  route: DayRoute | null,
): number | null {
  const leg = route?.legs.find(
    (l) => l.fromContentId === from.contentId && l.toContentId === to.contentId,
  );
  return leg?.durationMinutes ?? null;
}

// 앞 장소가 끝나고 다음 장소가 시작할 때까지(분). 서버는 자정을 넘긴 시각을 23:59로 자르고 앱은
// 비운다. 둘 다 간격을 말해 주지 않는다.
function gapBetween(from: ItineraryStop, to: ItineraryStop): number | null {
  const end = parseTimeToMinutes(from.endTime);
  const start = parseTimeToMinutes(to.startTime);
  if (end === null || start === null || start >= LAST_MINUTE) return null;
  return start >= end ? start - end : null;
}

// 간격이 모두 이동 시간인지. 서버와 화면이 쓰는 길찾기가 달라 같은 길도 조금 다르므로 3할까지
// 봐준다. 짧은 길은 몇 분 차이로도 넘고 긴 길은 대기까지 덮으므로 3분에서 15분 사이로 둔다.
const hasNoWaiting = (gap: number, road: number): boolean =>
  gap <= road + Math.min(15, Math.max(3, road * 0.3));

// 구간의 합이 total이 되게 비율로 맞춘다. 어느 구간도 1분보다 짧거나 max보다 길지 않다.
function fitTo(total: number, legs: { minutes: number; max: number }[]): number[] {
  const clamp = (minutes: number, max: number) => Math.min(max, Math.max(1, minutes));
  const weights = legs.map(({ minutes }) => Math.max(1, minutes));
  const ratio = total / sumOf(weights);
  const fitted = legs.map(({ max }, i) => clamp(Math.round(weights[i] * ratio), max));
  // 반올림으로 남거나 모자란 만큼은 티가 덜 나게 긴 구간부터 준다.
  const longestFirst = fitted.map((_, index) => index).sort((a, b) => fitted[b] - fitted[a]);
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

// 구간의 합을 서버 합계에 맞춘다. 확실한 구간은 시각표의 간격 그대로 두고 남은 합계를 나머지에
// 나눈다. 그렇게 나눌 수 없으면 0분이 아닌 구간 모두에 나눈다.
function settle(total: number, legs: Leg[]): number[] {
  const share = (rest: number, isShared: (leg: Leg) => boolean) => {
    const shared = fitTo(rest, legs.filter(isShared)).values();
    return legs.map((leg) => (isShared(leg) ? (shared.next().value ?? leg.minutes) : leg.minutes));
  };
  const unsure = legs.filter((leg) => !leg.isSure);
  const rest = total - sumOf(legs.filter((leg) => leg.isSure).map((leg) => leg.minutes));
  if (unsure.length > 0 && rest >= unsure.length && rest <= sumOf(unsure.map((leg) => leg.max))) {
    return share(rest, (leg) => !leg.isSure);
  }
  const canShareAll = total >= legs.filter((leg) => leg.max > 0).length;
  return canShareAll ? share(total, (leg) => leg.max > 0) : legs.map((leg) => leg.minutes);
}

/**
 * 자동차로 다음 장소까지 걸리는 시간(분)들. 서버가 시각을 매길 때와 화면에 길을 그릴 때 쓰는
 * 길찾기는 서로 달라 시간이 다르다. 보이는 시간은 시각표와 맞고, 더하면 하루 합계가 되어야
 * 하므로 길찾기 시간을 그대로 쓰지 않는다. 모르면 null이다.
 *
 * dayStops는 withTravelTimes를 거친 하루다. total은 서버의 하루 합계로, 고친 날이면 맞지 않으므로
 * null을 준다. travelMode는 이동 수단이 남지 않은 옛 일정이면 null이다.
 */
export function legMinutes(
  dayStops: ItineraryStop[],
  route: DayRoute | null,
  total: number | null,
  travelMode: TravelMode | null = null,
): (number | null)[] {
  const pairs = dayStops.slice(1).map((to, i) => {
    const from = dayStops[i];
    return { to, road: roadBetween(from, to, route), gap: gapBetween(from, to) };
  });
  const roads = pairs.map(({ road }) => road).filter((road) => road !== null);
  if (travelMode === null && total !== null && roads.length > 0 && roads.length === pairs.length) {
    const roadTotal = sumOf(roads);
    if (total > roadTotal * OTHER_MODE_RATIO && total - roadTotal > OTHER_MODE_GAP) return roads;
  }

  const gaps = pairs.map(({ gap }) => gap).filter((gap) => gap !== null);
  if (gaps.length === pairs.length && sumOf(gaps) === total) return gaps;

  const legs = pairs.map(({ to, road, gap }): Leg | null => {
    // 길을 모르면 간격에 대기가 섞였는지 알 수 없다.
    if (road === null) return null;
    // 이동 시간을 넣지 못한 채 저장된 구간도 0분이다. 바로 옆이 아니거나 다른 간격만으로 합계가
    // 안 되면 모르는 것으로 본다.
    const isUnknown =
      gap === null || (gap === 0 && (total === null || road > 3 || total > sumOf(gaps)));
    if (isUnknown || (total === null && to.excludesTravel)) {
      return { minutes: road, max: Number.POSITIVE_INFINITY, isSure: false };
    }
    const isSure = hasNoWaiting(gap, road);
    return { minutes: isSure ? gap : road, max: gap, isSure };
  });
  const found = legs.filter((leg) => leg !== null);
  // 서버 합계가 없으면 이 구간들을 더한 것이 하루 합계다.
  return total === null || found.length < legs.length
    ? legs.map((leg) => leg?.minutes ?? null)
    : settle(total, found);
}

const stopsOfDay = (stops: ItineraryStop[], day: number) => stops.filter((s) => s.day === day);

// 서버의 하루 이동 합계(분). 고친 날이거나 서버가 만들지 않은 일정이면 null이다.
function serverMinutes(
  dayStops: ItineraryStop[],
  day: number,
  source: ServerSchedule | null,
): number | null {
  if (!source || !isDayUnchanged(dayStops, stopsOfDay(source.stops, day))) return null;
  return source.travelByDay[day]?.totalTravelMinutes ?? null;
}

/**
 * 화면에 보일 하루의 길. 구간의 시간만 시각표에 맞춘 값(legMinutes)으로 바꾼다. dayStops는
 * withTravelTimes를 거친 하루다. 대중교통 안은 시각표가 자동차 시간이 아니라 길찾기 시간 그대로 둔다.
 */
export function withLegMinutes(
  route: DayRoute | null,
  dayStops: ItineraryStop[],
  source: ServerSchedule | null,
  travelMode: TravelMode | null,
): DayRoute | null {
  if (route?.distanceBasis !== 'ROAD' || travelMode === 'TRANSIT' || dayStops.length === 0) {
    return route;
  }
  const total = serverMinutes(dayStops, dayStops[0].day, source);
  const minutes = legMinutes(dayStops, route, total, travelMode);
  return {
    ...route,
    legs: route.legs.map((leg) => {
      const index = dayStops.findIndex((s) => s.contentId === leg.fromContentId);
      // 위치를 모르는 곳을 건너뛴 길은 시각표의 구간이 아니다.
      const isNext = dayStops[index + 1]?.contentId === leg.toContentId;
      return { ...leg, durationMinutes: (isNext ? minutes[index] : null) ?? leg.durationMinutes };
    }),
  };
}

/**
 * 지금 일정에 맞는 비교 지표. 고치지 않았으면 서버 값이고, 고쳤으면 맞지 않게 된 값을 null로
 * 비운다. 자동차의 이동 시간은 서버 값이 없거나 맞지 않으면 구간 시간을 더한다. stops는 withTravelTimes를 거친 전체 일정이다.
 */
export function currentMetrics(
  stops: ItineraryStop[],
  routeByDay: Record<number, DayRoute | null>,
  variant: ItineraryVariant,
): Pick<VariantMetrics, 'totalTravelMinutes' | 'totalWalkingMinutes' | 'totalTransitCost'> {
  const { stops: sourceStops, travelMode, metrics } = variant;
  const days = [...new Set([...stops, ...sourceStops].map((s) => s.day))];
  const isUnchanged = days.every((day) =>
    isDayUnchanged(stopsOfDay(stops, day), stopsOfDay(sourceStops, day)),
  );
  // 서버가 시간표를 짜지 못한 자동차 안은 고치지 않았어도 합계가 없다. 구간 시간을 더해 보여 준다.
  const isMissingTotal = travelMode === 'CAR' && metrics.totalTravelMinutes === null;
  if (isUnchanged && !isMissingTotal) return metrics;

  const minutes = days.flatMap((day) => {
    const dayStops = stopsOfDay(stops, day);
    const total = serverMinutes(dayStops, day, variant);
    return total ?? legMinutes(dayStops, routeByDay[day] ?? null, total, travelMode);
  });
  const known = minutes.filter((m) => m !== null);
  return {
    // 길찾기는 자동차 것뿐이라 고친 대중교통 안의 시간은 알 수 없다. 하나라도 모르면 나머지만
    // 더한 값이 전체보다 짧다.
    totalTravelMinutes:
      travelMode === 'CAR' && known.length === minutes.length ? sumOf(known) : null,
    // 도보는 대중교통에만 있고, 교통비는 이동 거리와 승차 횟수로 낸 값이라 고치면 맞지 않는다.
    totalWalkingMinutes: null,
    totalTransitCost: null,
  };
}
