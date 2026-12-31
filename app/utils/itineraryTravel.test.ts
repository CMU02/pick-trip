import { describe, expect, it } from 'vitest';
import { generateItinerary } from '../services/generateItinerary';
import { addStop, moveStop, removeStop, withTravelTimes } from '../services/scheduleActions';
import type {
  ItineraryStop,
  ItineraryVariant,
  ServerSchedule,
  TravelMode,
} from '../types/itinerary';
import type { DayRoute } from '../types/route';
import { currentMetrics, isDayUnchanged, legMinutes, withLegMinutes } from './itineraryTravel';

const stop = (contentId: string, startTime: string, endTime: string, day = 1): ItineraryStop => ({
  contentId,
  day,
  startTime,
  endTime,
  reason: '',
  addedByAi: false,
  addedForRest: false,
});
// 장소와 그 앞 장소에서 오는 길찾기 시간(분). null이면 직선거리만 아는 날이다.
const routeOf = (ids: string[], minutes: number[] | null): DayRoute => ({
  distanceBasis: minutes ? 'ROAD' : 'STRAIGHT',
  legs: ids.slice(1).map((toContentId, i) => ({
    fromContentId: ids[i],
    toContentId,
    distanceKm: 1,
    durationMinutes: minutes?.[i] ?? null,
  })),
  totalDistanceKm: ids.length - 1,
  totalDurationMinutes: minutes?.reduce((sum, m) => sum + m, 0) ?? null,
  road: null,
});
const sum = (legs: (number | null)[]) => legs.reduce<number>((total, leg) => total + (leg ?? 0), 0);
// 서버가 준 날. a와 b, b와 c 사이의 이동이 들어 있다.
const serverStops = () => [
  stop('a', '09:00', '10:00'),
  stop('b', '10:20', '12:20'),
  stop('c', '12:30', '13:00'),
];
const variantOf = (
  stops: ItineraryStop[],
  totals: Record<number, number | null>,
  travelMode: TravelMode = 'CAR',
): ItineraryVariant => ({
  label: '',
  travelMode,
  title: '',
  stops,
  travelByDay: Object.fromEntries(
    Object.entries(totals).map(([day, totalTravelMinutes]) => [
      day,
      { totalTravelMinutes, totalTravelKm: null },
    ]),
  ),
  adjustments: [],
  unplaced: [],
  metrics: {
    totalTravelMinutes: sum(Object.values(totals)),
    totalWalkingMinutes: travelMode === 'TRANSIT' ? 12 : 0,
    totalTransitCost: 3000,
    placeCount: stops.length,
    unavailableReasons: {},
  },
});
// 서버가 저장했다가 돌려준 모양. 앱에서만 쓰는 값은 남지 않는다.
const savedStops = (stops: ItineraryStop[]) =>
  stops.map((s) => stop(s.contentId, s.startTime, s.endTime, s.day));
const legsOf = (route: DayRoute | null) => route?.legs.map((leg) => leg.durationMinutes);

// 숫자는 웹(client/src/lib/itineraryTravel.test.ts)과 같아야 한다.
describe('legMinutes', () => {
  it('간격의 합이 하루 합계와 같으면 길찾기 대신 간격을 쓴다', () => {
    expect(legMinutes(serverStops(), routeOf(['a', 'b', 'c'], [25, 8]), 30)).toEqual([20, 10]);
  });

  describe('개장 대기가 낀 날', () => {
    // a와 b 사이는 이동 50분, b와 c 사이는 이동 60분과 대기 70분이다.
    const waitingStops = () => [
      stop('a', '09:00', '10:00'),
      stop('b', '10:50', '11:50'),
      stop('c', '14:00', '15:00'),
    ];

    it.each([
      [55, 62],
      [45, 62],
      [45, 40],
      [90, 200],
      [0, 60],
    ])('길찾기가 %i분, %i분이어도 구간의 합이 하루 합계다', (first, second) => {
      const legs = legMinutes(waitingStops(), routeOf(['a', 'b', 'c'], [first, second]), 110);
      expect(sum(legs)).toBe(110);
      expect(legs[0]).toBeGreaterThan(0);
      expect(legs[0]).toBeLessThanOrEqual(50);
      expect(legs[1]).toBeLessThanOrEqual(130);
    });

    // 9시부터 한 시간씩 머물고, 그 사이의 간격이 gaps인 하루.
    const stopsOf = (gaps: number[]) => {
      let end = 9 * 60;
      const at = (minutes: number) =>
        `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
      return [0, ...gaps].map((gap, i) => {
        const start = end + gap;
        end = start + 60;
        return stop('abcd'[i], at(start), at(end));
      });
    };
    const ids = ['a', 'b', 'c', 'd'];

    it.each([
      ['대기가 없는 구간은 간격 그대로다', [90, 30], 80, [55, 33], [50, 30]],
      [
        '대기가 있는 구간이 여럿이면 남은 합계만 나눈다',
        [90, 30, 120],
        110,
        [44, 33, 44],
        [40, 30, 40],
      ],
      ['바로 옆이면 간격 0분은 0분이다', [0, 120], 50, [3, 55], [0, 50]],
      [
        '모두 대기가 없어 보여 나눌 곳이 없으면 모두 비율로 맞춘다',
        [33, 33],
        60,
        [30, 30],
        [30, 30],
      ],
      ['남은 합계가 모자라면 모두 비율로 맞춘다', [60, 100], 60, [60, 20], [45, 15]],
    ])('%s', (_, gaps, total, roads, legs) => {
      const route = routeOf(ids.slice(0, gaps.length + 1), roads);
      expect(legMinutes(stopsOf(gaps), route, total)).toEqual(legs);
    });

    it.each([
      ['긴 길의 15분까지는 이동', 115, 100, 115],
      ['긴 길의 15분이 넘으면 대기', 125, 100, 100],
      ['짧은 길의 3분까지는 이동', 6, 3, 6],
      ['짧은 길의 3분이 넘으면 대기', 7, 3, 3],
      ['그 사이는 3할까지 이동', 52, 40, 52],
      ['3할이 넘으면 대기', 53, 40, 40],
      ['0분은 모르는 것', 0, 8, 8],
    ])('합계가 없는 날: %s', (_, gap, road, shown) => {
      expect(legMinutes(stopsOf([gap]), routeOf(['a', 'b'], [road]), null)).toEqual([shown]);
    });

    it.each([55, 45])('구간이 하나면 길찾기가 %i분이어도 하루 합계가 곧 그 구간이다', (road) => {
      const stops = [stop('a', '09:00', '10:00'), stop('b', '12:00', '13:00')];
      expect(legMinutes(stops, routeOf(['a', 'b'], [road]), 50)).toEqual([50]);
    });

    it('길을 모르면 대기가 섞인 간격을 이동 시간이라고 하지 않는다', () => {
      expect(legMinutes(waitingStops(), null, 110)).toEqual([null, null]);
      expect(legMinutes(waitingStops(), routeOf(['a', 'b', 'c'], null), 110)).toEqual([null, null]);
    });
  });

  it('고친 날은 앞 구간에 간격을, 고친 뒤 구간에 길찾기 시간을 쓴다', () => {
    const edited = removeStop(
      [
        stop('a', '09:00', '10:00'),
        stop('b', '10:50', '11:50'),
        stop('c', '12:20', '13:20'),
        stop('d', '13:30', '14:30'),
      ],
      'c',
    );
    const route = routeOf(['a', 'b', 'd'], [55, 17]);
    const timed = withTravelTimes(edited, { 1: route });
    expect(timed.map((s) => s.startTime)).toEqual(['09:00', '10:50', '12:07']);
    expect(legMinutes(timed, route, null)).toEqual([50, 17]);
  });

  it('고친 날의 앞 구간에 개장 대기가 있으면 대기를 넣지 않는다', () => {
    const edited = moveStop(
      [
        stop('a', '09:00', '10:00'),
        stop('b', '12:00', '13:00'),
        stop('c', '13:10', '14:10'),
        stop('d', '14:20', '15:20'),
      ],
      'c',
      'down',
    );
    const route = routeOf(['a', 'b', 'd', 'c'], [55, 17, 9]);
    expect(legMinutes(withTravelTimes(edited, { 1: route }), route, null)).toEqual([55, 17, 9]);
  });

  it('합계가 없는 날도 시각표의 간격을 쓴다', () => {
    const stops = [stop('a', '11:00', '12:00'), stop('b', '12:50', '13:50')];
    expect(legMinutes(stops, routeOf(['a', 'b'], [55]), null)).toEqual([50]);
  });

  it('시각이 없으면 길찾기 시간을 쓰되, 합계가 있으면 거기에 맞춘다', () => {
    const stops = [stop('a', '', ''), stop('b', '', '')];
    const route = routeOf(['a', 'b'], [55]);
    expect(legMinutes(stops, route, null)).toEqual([55]);
    expect(legMinutes(stops, route, 50)).toEqual([50]);
  });

  it('서버가 자정에 자른 구간은 0분이라고 하지 않고, 합은 하루 합계다', () => {
    // 실제로는 b까지 50분, c까지 60분 걸린다.
    const stops = [
      stop('a', '20:00', '21:00'),
      stop('b', '21:50', '23:30'),
      stop('c', '23:59', '23:59'),
    ];
    const legs = legMinutes(stops, routeOf(['a', 'b', 'c'], [55, 66]), 110);
    expect(sum(legs)).toBe(110);
    expect(legs[0]).toBeLessThanOrEqual(50);
    expect(legs[1]).toBeGreaterThan(29);
  });

  it('고쳐서 자정을 넘겨 시각이 빈 구간은 길찾기 시간이다', () => {
    const edited = moveStop(
      [stop('a', '20:00', '21:00'), stop('b', '21:30', '23:30')],
      'a',
      'down',
    );
    const route = routeOf(['b', 'a'], [130]);
    const timed = withTravelTimes(edited, { 1: route });
    expect(timed[1].startTime).toBe('');
    expect(legMinutes(timed, route, null)).toEqual([130]);
  });

  // 앱은 끝나는 시각만 자정을 넘기면 그것만 비운다.
  it('끝나는 시각만 빈 곳의 앞 구간은 간격, 뒤 구간은 길찾기 시간이다', () => {
    const stops = [stop('a', '21:00', '22:00'), stop('b', '22:20', ''), stop('c', '', '')];
    expect(legMinutes(stops, routeOf(['a', 'b', 'c'], [22, 40]), null)).toEqual([20, 40]);
  });

  it('위치를 모르는 곳이 있으면 이어지지 않은 구간은 모르는 것이다', () => {
    const stops = [
      stop('a', '09:00', '10:00'),
      stop('b', '10:50', '11:50'),
      stop('c', '12:30', '13:00'),
    ];
    // c의 위치를 몰라 a와 b 사이의 길만 안다.
    expect(legMinutes(stops, routeOf(['a', 'b'], [55]), null)).toEqual([50, null]);
    expect(legMinutes(stops, routeOf(['a', 'c'], [70]), null)).toEqual([null, null]);
  });

  describe('이동 수단이 남지 않은 옛 일정', () => {
    it.each([
      ['합계가 길찾기의 2배를 넘으면 길찾기 시간', '11:35', 95, 20, 20],
      ['조금 다를 뿐이면 시각표의 시간', '10:50', 50, 55, 50],
      ['2배를 넘어도 차이가 10분 이하면 시각표의 시간', '10:05', 5, 2, 5],
      ['차이가 커도 2배까지는 시각표의 시간', '11:20', 80, 40, 80],
    ])('%s을 쓴다', (_, start, total, road, shown) => {
      const stops = [stop('a', '09:00', '10:00'), stop('b', start, '13:00')];
      expect(legMinutes(stops, routeOf(['a', 'b'], [road]), total)).toEqual([shown]);
    });

    it('자동차인 것을 알면 합계가 아무리 길어도 서버 값이다', () => {
      const stops = [stop('a', '09:00', '10:00'), stop('b', '11:35', '13:00')];
      expect(legMinutes(stops, routeOf(['a', 'b'], [20]), 95, 'CAR')).toEqual([95]);
    });
  });
});

describe('withLegMinutes', () => {
  const route = routeOf(['a', 'b', 'c'], [25, 8]);

  it('자동차 안은 시각표에 맞춘 시간으로 바꾸고 거리는 그대로 둔다', () => {
    const variant = variantOf(serverStops(), { 1: 30 });
    const shown = withLegMinutes(route, variant.stops, variant, 'CAR');
    expect(legsOf(shown)).toEqual([20, 10]);
    expect(shown?.legs.map((leg) => leg.distanceKm)).toEqual([1, 1]);
  });

  it('대중교통 안은 길찾기 시간 그대로다', () => {
    const variant = variantOf(serverStops(), { 1: 30 }, 'TRANSIT');
    expect(withLegMinutes(route, variant.stops, variant, 'TRANSIT')).toBe(route);
  });

  it('비로그인 예시 일정은 고치기 전에도 뒤에도 길찾기 시간 그대로다', () => {
    const { stops } = generateItinerary({
      selectedIds: ['a', 'b', 'c'],
      priorities: {},
      totalDays: 1,
    });
    expect(legsOf(withLegMinutes(route, stops, null, null))).toEqual([25, 8]);

    const edited = routeOf(['a', 'c', 'b'], [31, 8]);
    const timed = withTravelTimes(moveStop(stops, 'c', 'up'), { 1: edited });
    expect(legsOf(withLegMinutes(edited, timed, null, null))).toEqual([31, 8]);
  });

  it('직선거리만 알면 시간을 지어내지 않는다', () => {
    const variant = variantOf(serverStops(), { 1: 30 });
    const straight = routeOf(['a', 'b', 'c'], null);
    expect(withLegMinutes(straight, variant.stops, variant, 'CAR')).toBe(straight);
    expect(withLegMinutes(null, variant.stops, variant, 'CAR')).toBeNull();
  });

  it('위치를 모르는 곳을 건너뛴 길은 길찾기 시간 그대로다', () => {
    const variant = variantOf(serverStops(), { 1: 30 });
    const skipped = routeOf(['a', 'c'], [31]);
    expect(legsOf(withLegMinutes(skipped, variant.stops, variant, 'CAR'))).toEqual([31]);
  });

  describe('저장하기 전과 뒤의 시간이 같다', () => {
    const waiting = () => [
      stop('a', '09:00', '10:00'),
      stop('b', '12:00', '13:00'),
      stop('c', '13:10', '14:10'),
      stop('d', '14:20', '15:20'),
    ];
    it.each([
      ['고치지 않은 날', (s: ItineraryStop[]) => s, ['a', 'b', 'c', 'd'], [55, 17, 9]],
      [
        '순서를 바꾼 날',
        (s: ItineraryStop[]) => moveStop(s, 'c', 'down'),
        ['a', 'b', 'd', 'c'],
        [55, 17, 9],
      ],
      ['장소를 뺀 날', (s: ItineraryStop[]) => removeStop(s, 'b'), ['a', 'c', 'd'], [70, 9]],
      ['마지막 장소를 뺀 날', (s: ItineraryStop[]) => removeStop(s, 'd'), ['a', 'b', 'c'], [55, 9]],
      [
        '순서를 바꿨다 되돌려 시각이 처음과 같은 날',
        (s: ItineraryStop[]) => moveStop(moveStop(s, 'd', 'up'), 'c', 'up'),
        ['a', 'b', 'c', 'd'],
        [55, 10, 10],
      ],
    ])('%s', (_, edit, ids, roads) => {
      const variant = variantOf(waiting(), { 1: 71 });
      const dayRoute = routeOf(ids, roads);
      const timed = withTravelTimes(edit(variant.stops), { 1: dayRoute });
      const stops = savedStops(timed);
      const saved: ServerSchedule = {
        stops,
        // 고친 날의 합계는 저장하지 않는다(toSaveBody).
        travelByDay: isDayUnchanged(timed, variant.stops) ? variant.travelByDay : {},
      };
      expect(legsOf(withLegMinutes(dayRoute, stops, saved, 'CAR'))).toEqual(
        legsOf(withLegMinutes(dayRoute, timed, variant, 'CAR')),
      );
    });
  });
});

describe('currentMetrics', () => {
  const HIDDEN = { totalTravelMinutes: null, totalWalkingMinutes: null, totalTransitCost: null };
  const day2 = () => [stop('x', '09:00', '10:00', 2), stop('y', '10:15', '11:00', 2)];
  const car = () => variantOf([...serverStops(), ...day2()], { 1: 30, 2: 15 });
  const day2Route = routeOf(['x', 'y'], [19]);
  const metricsOf = (
    variant: ItineraryVariant,
    stops: ItineraryStop[],
    routeByDay: Record<number, DayRoute | null>,
  ) => currentMetrics(withTravelTimes(stops, routeByDay), routeByDay, variant);

  it.each(['CAR', 'TRANSIT'] as const)('고치지 않은 %s 안은 서버 값 그대로다', (travelMode) => {
    const variant = variantOf(serverStops(), { 1: 30 }, travelMode);
    expect(metricsOf(variant, variant.stops, {})).toEqual(variant.metrics);
  });

  it('고친 날은 구간의 합, 고치지 않은 날은 서버 합계로 다시 더한다', () => {
    const variant = car();
    const day1Route = routeOf(['b', 'a', 'c'], [49, 10]);
    const metrics = metricsOf(variant, moveStop(variant.stops, 'a', 'down'), {
      1: day1Route,
      2: day2Route,
    });
    // 2일차는 길찾기(19분)가 아니라 서버 합계(15분)다.
    expect(metrics).toEqual({ ...HIDDEN, totalTravelMinutes: 59 + 15 });
  });

  it('고치지 않은 날은 길을 몰라도 서버 합계를 쓴다', () => {
    const variant = car();
    const edited = moveStop(variant.stops, 'a', 'down');
    const routes = { 1: routeOf(['b', 'a', 'c'], [49, 10]), 2: null };
    expect(metricsOf(variant, edited, routes).totalTravelMinutes).toBe(74);
  });

  it('마지막 장소를 빼면 남은 구간의 합이다', () => {
    const variant = car();
    const metrics = metricsOf(variant, removeStop(variant.stops, 'c'), {
      1: routeOf(['a', 'b'], [18]),
      2: day2Route,
    });
    expect(metrics.totalTravelMinutes).toBe(20 + 15);
  });

  it('위쪽 합계는 보이는 구간을 더한 값이다', () => {
    const variant = variantOf(serverStops(), { 1: 30 });
    const route = routeOf(['a', 'c', 'b'], [7, 11]);
    const timed = withTravelTimes(moveStop(variant.stops, 'b', 'down'), { 1: route });
    const shown = legsOf(withLegMinutes(route, timed, variant, 'CAR')) ?? [];
    expect(currentMetrics(timed, { 1: route }, variant).totalTravelMinutes).toBe(sum(shown));
  });

  it.each([
    ['길을 아직 못 받았으면', null],
    ['직선거리만 알면', routeOf(['b', 'a', 'c'], null)],
    ['위치를 모르는 곳이 있으면', routeOf(['b', 'c'], [30])],
  ])('고친 날의 %s 합계를 숨긴다', (_, route) => {
    const variant = car();
    const edited = moveStop(variant.stops, 'a', 'down');
    expect(metricsOf(variant, edited, { 1: route, 2: day2Route })).toEqual(HIDDEN);
  });

  it('고친 대중교통 안은 모두 숨긴다', () => {
    const variant = variantOf(serverStops(), { 1: 30 }, 'TRANSIT');
    const edited = moveStop(variant.stops, 'a', 'down');
    expect(metricsOf(variant, edited, { 1: routeOf(['b', 'a', 'c'], [49, 10]) })).toEqual(HIDDEN);
  });

  it('순서를 바꿨다 되돌리면 시각까지 처음과 같을 때만 서버 값이다', () => {
    const variant = variantOf(serverStops(), { 1: 30 });
    const restored = moveStop(moveStop(variant.stops, 'a', 'down'), 'a', 'up');
    const ids = ['a', 'b', 'c'];
    expect(metricsOf(variant, restored, { 1: routeOf(ids, [20, 10]) })).toEqual(variant.metrics);
    expect(metricsOf(variant, restored, { 1: routeOf(ids, [25, 8]) })).toEqual({
      ...HIDDEN,
      totalTravelMinutes: 33,
    });
    expect(metricsOf(variant, restored, { 1: null })).toEqual(HIDDEN);
  });

  it('다른 안으로 바꾸면 그 안의 서버 값이다', () => {
    const transit = variantOf(serverStops().reverse(), { 1: 70 }, 'TRANSIT');
    expect(metricsOf(transit, transit.stops, {})).toEqual(transit.metrics);
  });

  it('하루의 장소를 모두 빼면 남은 날만 더한다', () => {
    const variant = car();
    const stops = day2();
    expect(metricsOf(variant, stops, { 2: day2Route }).totalTravelMinutes).toBe(15);
  });

  it('장소를 모두 빼면 이동이 0분이고 처음 값은 남지 않는다', () => {
    expect(metricsOf(car(), [], {})).toEqual({ ...HIDDEN, totalTravelMinutes: 0 });
  });

  it('한 곳뿐인 날은 길이 없어도 0분이다', () => {
    const variant = car();
    const stops = addStop(variant.stops, 'z', 3);
    expect(metricsOf(variant, stops, { 1: null, 2: null }).totalTravelMinutes).toBe(45);
  });
});
