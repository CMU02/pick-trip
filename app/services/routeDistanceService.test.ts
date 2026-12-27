import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Content } from '../types/content';
import type { ItineraryStop } from '../types/itinerary';
import { getDayRoute } from './routeDistanceService';

const { post } = vi.hoisted(() => ({ post: vi.fn() }));
vi.mock('axios', () => ({ default: { post } }));

const content = (id: string, latitude: number) =>
  ({ id, name: id, latitude, longitude: 127.7 }) as Content;
const contentById = { a: content('a', 35), b: content('b', 35.004), c: content('c', 35.006) };
const stops = ['a', 'b', 'c'].map((contentId) => ({ contentId, day: 1 }) as ItineraryStop);

const respond = (path: unknown, segmentCount = 2) =>
  post.mockResolvedValue({
    data: {
      ok: true,
      route: {
        totalDistanceMeters: 3000,
        totalDurationSeconds: 600,
        segments: Array.from({ length: segmentCount }, () => ({
          distanceMeters: 1500,
          durationSeconds: 300,
        })),
        path,
      },
    },
  });

beforeEach(() => {
  post.mockReset();
});

describe('getDayRoute', () => {
  it('실도로면 선과 구간별 라벨 자리를 함께 싣는다', async () => {
    respond([0, 1, 2, 3, 4, 5, 6].map((step) => [127.7, 35 + step / 1000]));
    const route = await getDayRoute(stops, contentById);
    expect(route?.distanceBasis).toBe('ROAD');
    expect(route?.road).toEqual({
      path: [
        { latitude: 35, longitude: 127.7 },
        { latitude: 35.006, longitude: 127.7 },
      ],
      legMidpoints: [
        { latitude: 35.002, longitude: 127.7 },
        { latitude: 35.005, longitude: 127.7 },
      ],
    });
  });

  it('도로 좌표만 못 쓰면 실도로 거리는 남기고 도로는 비운다', async () => {
    respond(undefined);
    const route = await getDayRoute(stops, contentById);
    expect(route).toMatchObject({ distanceBasis: 'ROAD', totalDistanceKm: 3, road: null });
  });

  it('직선거리로 대신할 때는 도로가 없다', async () => {
    respond([], 1);
    expect(await getDayRoute(stops, contentById)).toMatchObject({
      distanceBasis: 'STRAIGHT',
      road: null,
    });
  });
});
