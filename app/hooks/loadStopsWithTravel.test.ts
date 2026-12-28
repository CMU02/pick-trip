import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { moveStop } from '../services/scheduleActions';
import type { Content } from '../types/content';
import type { ItineraryStop } from '../types/itinerary';
import type { DayRoute } from '../types/route';
import { dayRouteQuery, loadStopsWithTravel, ROUTE_WAIT_MS } from './useItineraryRoutes';

const { getDayRoute } = vi.hoisted(() => ({ getDayRoute: vi.fn() }));
vi.mock('../services/routeDistanceService', () => ({ getDayRoute }));

const stop = (contentId: string, startTime: string, endTime: string): ItineraryStop => ({
  contentId,
  day: 1,
  startTime,
  endTime,
  reason: '',
  addedByAi: false,
  addedForRest: false,
});
const contents = (...ids: string[]) => Object.fromEntries(ids.map((id) => [id, { id } as Content]));
const all = contents('a', 'b', 'c');
const aiStops = () => [
  stop('a', '09:00', '10:00'),
  stop('b', '11:00', '12:00'),
  stop('c', '13:00', '14:00'),
];
// a → c → b
const edited = () => moveStop(aiStops(), 'c', 'up');
const route = {
  legs: [
    { fromContentId: 'a', toContentId: 'c', distanceKm: 1, durationMinutes: 20 },
    { fromContentId: 'c', toContentId: 'b', distanceKm: 1, durationMinutes: 15 },
  ],
} as DayRoute;
const startsOf = (stops: ItineraryStop[]) => stops.map((s) => s.startTime);
const WITH_TRAVEL = ['09:00', '10:20', '11:35'];
const WITHOUT_TRAVEL = ['09:00', '10:00', '11:00'];

let client: QueryClient;
// 화면이 순서를 바꾼 직후 이미 시작한 조회. 돌려주는 함수를 부르면 화면을 나간 것이 된다.
const startOnScreen = (stops: ItineraryStop[]) =>
  new QueryObserver(client, dayRouteQuery(1, stops, all, false)).subscribe(() => {});

beforeEach(() => {
  vi.useFakeTimers();
  client = new QueryClient();
  getDayRoute.mockReset();
});
afterEach(() => {
  client.clear();
  vi.useRealTimers();
});

describe('loadStopsWithTravel', () => {
  it('고치자마자 저장해도 진행 중인 조회를 기다려 이동 시간을 넣는다', async () => {
    getDayRoute.mockImplementation(
      () => new Promise((resolve) => setTimeout(() => resolve(route), 1500)),
    );
    const stops = edited();
    const leave = startOnScreen(stops);
    const saving = loadStopsWithTravel(client, stops, all, false);
    await vi.advanceTimersByTimeAsync(1500);

    expect(startsOf(await saving)).toEqual(WITH_TRAVEL);
    expect(getDayRoute).toHaveBeenCalledTimes(1);
    leave();
  });

  it('기다리는 동안 화면을 나가도 이동 시간을 넣는다', async () => {
    getDayRoute.mockImplementation(
      () => new Promise((resolve) => setTimeout(() => resolve(route), 1500)),
    );
    const stops = edited();
    const leave = startOnScreen(stops);
    const saving = loadStopsWithTravel(client, stops, all, false);
    leave();
    await vi.advanceTimersByTimeAsync(1500);

    expect(startsOf(await saving)).toEqual(WITH_TRAVEL);
  });

  it('조회가 끝나지 않으면 정한 시간만 기다리고 그대로 저장한다', async () => {
    getDayRoute.mockImplementation(() => new Promise(() => {}));
    const done = vi.fn();
    const saving = loadStopsWithTravel(client, edited(), all, false).then((stops) => {
      done();
      return stops;
    });

    await vi.advanceTimersByTimeAsync(ROUTE_WAIT_MS - 1);
    expect(done).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(startsOf(await saving)).toEqual(WITHOUT_TRAVEL);
  });

  it('조회가 실패하면 그대로 저장한다', async () => {
    getDayRoute.mockRejectedValue(new Error('network'));

    expect(startsOf(await loadStopsWithTravel(client, edited(), all, false))).toEqual(
      WITHOUT_TRAVEL,
    );
  });

  it('화면이 이미 받은 경로가 있으면 다시 조회하지 않는다', async () => {
    const stops = edited();
    client.setQueryData(dayRouteQuery(1, stops, all, false).queryKey, route);

    expect(startsOf(await loadStopsWithTravel(client, stops, all, false))).toEqual(WITH_TRAVEL);
    expect(getDayRoute).not.toHaveBeenCalled();
  });

  it('고치지 않은 일정은 조회하지 않고 그대로 둔다', async () => {
    const stops = aiStops();

    expect(await loadStopsWithTravel(client, stops, all, false)).toEqual(stops);
    expect(getDayRoute).not.toHaveBeenCalled();
  });

  it.each([
    ['장소 정보를 아직 받는 중이면', contents('a', 'b'), true],
    ['장소 정보를 한 곳만 받았으면', contents('a'), false],
  ])('%s 화면처럼 조회하지 않고 바로 저장한다', async (_, contentById, isLoading) => {
    const saved = await loadStopsWithTravel(client, edited(), contentById, isLoading);

    expect(startsOf(saved)).toEqual(WITHOUT_TRAVEL);
    expect(getDayRoute).not.toHaveBeenCalled();
  });
});
