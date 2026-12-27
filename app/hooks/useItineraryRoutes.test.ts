import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Content } from '../types/content';
import type { ItineraryStop } from '../types/itinerary';
import { useItineraryRoutes } from './useItineraryRoutes';

interface DayQuery {
  queryKey: unknown[];
  enabled: boolean;
}

const { useQueries } = vi.hoisted(() => ({
  useQueries: vi.fn((_options: { queries: DayQuery[] }) => []),
}));
vi.mock('@tanstack/react-query', () => ({ useQueries }));
vi.mock('../services/routeDistanceService', () => ({ getDayRoute: vi.fn() }));

const stopsOf = (...contentIds: string[]) =>
  contentIds.map((contentId) => ({ contentId, day: 1 }) as ItineraryStop);
const loaded = (...contentIds: string[]) =>
  Object.fromEntries(contentIds.map((id) => [id, { id } as Content]));

function dayQuery(stops: ItineraryStop[], contents: Record<string, Content>, isLoading: boolean) {
  // biome-ignore lint/correctness/useHookAtTopLevel: useQueries를 가짜로 바꿔서 렌더 없이 불러도 된다
  useItineraryRoutes(stops, contents, 1, isLoading);
  return useQueries.mock.calls[0][0].queries[0];
}

beforeEach(() => {
  useQueries.mockClear();
});

describe('useItineraryRoutes', () => {
  it('일부만 도착했으면 더 받을 때까지 기다린다', () => {
    expect(dayQuery(stopsOf('a', 'b', 'c'), loaded('a', 'b'), true).enabled).toBe(false);
  });

  it('그날 장소가 다 도착했으면 다른 날을 받는 중이어도 조회한다', () => {
    expect(dayQuery(stopsOf('a', 'b'), loaded('a', 'b'), true).enabled).toBe(true);
  });

  it('끝내 못 받은 장소가 있으면 나머지로 조회한다', () => {
    const query = dayQuery(stopsOf('a', 'gone', 'b'), loaded('a', 'b'), false);
    expect(query).toMatchObject({ enabled: true, queryKey: ['itinerary-day-route', 1, 'a,b'] });
  });

  it('한 곳만 남으면 조회하지 않는다', () => {
    expect(dayQuery(stopsOf('a', 'gone'), loaded('a'), false).enabled).toBe(false);
  });

  it('순서를 바꾸면 다른 조회가 된다', () => {
    const before = dayQuery(stopsOf('a', 'b', 'c'), loaded('a', 'b', 'c'), false).queryKey;
    useQueries.mockClear();
    const after = dayQuery(stopsOf('a', 'c', 'b'), loaded('a', 'b', 'c'), false).queryKey;
    expect(after).not.toEqual(before);
  });
});
