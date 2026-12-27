import { describe, expect, it } from 'vitest';
import type { DayRoute, RouteCoordinate } from '../types/route';
import {
  buildDayRoad,
  findRoadMidpoint,
  parseRoadPath,
  pickRoadForStops,
  simplifyRoadPath,
  splitRoadByStops,
} from './roadPath';

const at = (latitude: number, longitude: number): RouteCoordinate => ({ latitude, longitude });
// 위도를 따라 곧게 뻗은 길 위의 점. 1칸은 약 111m다.
const north = (step: number, longitude = 127.7) =>
  at(Number((35 + step / 1000).toFixed(6)), longitude);
const steps = (path: RouteCoordinate[]) =>
  path.map((point) => Math.round((point.latitude - 35) * 1000));

describe('parseRoadPath', () => {
  it('[경도, 위도]를 이름 붙은 좌표로 바꾼다', () => {
    expect(
      parseRoadPath([
        [127.75, 35.06],
        [127.76, 35.07],
      ]),
    ).toEqual([at(35.06, 127.75), at(35.07, 127.76)]);
  });

  it('구간 경계에서 겹쳐 오는 같은 정점은 하나로 줄인다', () => {
    expect(
      parseRoadPath([
        [127.75, 35.06],
        [127.75, 35.06],
        [127.76, 35.07],
      ]),
    ).toHaveLength(2);
  });

  it.each([
    ['없음', undefined],
    ['null', null],
    ['배열이 아님', { 0: [127.75, 35.06] }],
    ['빈 배열', []],
    ['정점 하나', [[127.75, 35.06]]],
    [
      '같은 정점뿐',
      [
        [127.75, 35.06],
        [127.75, 35.06],
      ],
    ],
    ['정점이 배열이 아님', [[127.75, 35.06], null]],
    ['값이 모자람', [[127.75, 35.06], [127.76]]],
    [
      '문자열 좌표',
      [
        [127.75, 35.06],
        ['127.76', '35.07'],
      ],
    ],
    [
      'NaN',
      [
        [127.75, 35.06],
        [Number.NaN, 35.07],
      ],
    ],
    [
      '범위 밖',
      [
        [127.75, 35.06],
        [0, 0],
      ],
    ],
    [
      '위도·경도가 뒤바뀜',
      [
        [35.06, 127.75],
        [35.07, 127.76],
      ],
    ],
  ])('쓸 수 없는 응답이면 null이다: %s', (_name, raw) => {
    expect(parseRoadPath(raw)).toBeNull();
  });
});

describe('splitRoadByStops', () => {
  it('정류지에 가장 가까운 정점에서 나누고 경계 정점은 양쪽에 넣는다', () => {
    const path = [0, 1, 2, 3, 4, 5].map((step) => north(step));
    // 장소는 길에서 조금 떨어져 있다.
    const legs = splitRoadByStops(path, [north(0), north(2, 127.701), north(5)]);
    expect(legs.map(steps)).toEqual([
      [0, 1, 2],
      [2, 3, 4, 5],
    ]);
  });

  it('같은 길로 되돌아와도 방문 순서를 지킨다', () => {
    const path = [0, 2, 4, 6, 8, 10, 8, 6, 4, 2, 0].map((step) => north(step));
    const legs = splitRoadByStops(path, [north(0), north(10), north(4), north(0)]);
    expect(legs.map(steps)).toEqual([
      [0, 2, 4, 6, 8, 10],
      [10, 8, 6, 4],
      [4, 2, 0],
    ]);
  });

  it('돌아오는 길의 정점이 더 가까워도 다음 정류지보다 뒤로 가지 않는다', () => {
    // 4 근처를 지나 10까지 갔다가 4를 다시 지난다. 첫 정류지(4)는 돌아오는 차선 쪽에 붙어 있다.
    const back = 127.7004;
    const path = [
      ...[0, 2, 4, 6, 8, 10].map((step) => north(step)),
      ...[8, 6, 4, 2].map((step) => north(step, back)),
    ];
    const legs = splitRoadByStops(path, [north(0), north(4, back), north(10), north(2, back)]);
    expect(legs.map(steps)).toEqual([
      [0, 2, 4],
      [4, 6, 8, 10],
      [10, 8, 6, 4, 2],
    ]);
  });

  it('두 장소가 거의 같은 자리면 그 구간은 정점 하나다', () => {
    const path = [0, 1, 2, 3, 4].map((step) => north(step));
    const legs = splitRoadByStops(path, [north(0), north(2), north(2, 127.70001), north(4)]);
    expect(legs.map(steps)).toEqual([[0, 1, 2], [2], [2, 3, 4]]);
    expect(findRoadMidpoint(legs[1])).toEqual(north(2));
  });

  it('두 곳뿐이면 전체가 한 구간이다', () => {
    const path = [north(0), north(1), north(2)];
    expect(splitRoadByStops(path, [north(0), north(2)])).toEqual([path]);
  });

  it('정점보다 정류지가 많아도 구간 수는 정류지 수 - 1이다', () => {
    const stops = [north(0), north(1), north(2), north(3)];
    expect(splitRoadByStops([north(0), north(3)], stops)).toHaveLength(3);
  });
});

describe('findRoadMidpoint', () => {
  it('정점 개수가 아니라 길이의 절반 지점이다', () => {
    const midpoint = findRoadMidpoint([north(0), north(1), north(2), north(10)]);
    expect(midpoint.latitude).toBeCloseTo(35.005, 6);
    expect(midpoint.longitude).toBeCloseTo(127.7, 6);
  });
});

describe('simplifyRoadPath', () => {
  it('곧은 길의 가운데 정점은 빼고 꺾이는 정점은 남긴다', () => {
    const corner = north(5);
    const path = [north(0), north(1), north(3), corner, at(35.005, 127.705), at(35.005, 127.71)];
    expect(simplifyRoadPath(path)).toEqual([north(0), corner, at(35.005, 127.71)]);
  });

  it('갔다가 되돌아오는 끝 지점을 잃지 않는다', () => {
    const path = [0, 5, 10, 5, 0].map((step) => north(step));
    expect(steps(simplifyRoadPath(path))).toEqual([0, 10, 0]);
  });

  it('정점이 아주 많으면 상한 안으로 줄이고 시작과 끝은 지킨다', () => {
    const path = Array.from({ length: 5000 }, (_, i) =>
      at(35 + i / 10000, 127.7 + (i % 2) * 0.001 + Math.sin(i / 50) * 0.01),
    );
    const simplified = simplifyRoadPath(path, 500);
    expect(simplified.length).toBeLessThanOrEqual(500);
    expect(simplified.length).toBeGreaterThan(2);
    expect(simplified[0]).toEqual(path[0]);
    expect(simplified[simplified.length - 1]).toEqual(path[path.length - 1]);
  });
});

describe('buildDayRoad', () => {
  it('선과 구간마다 라벨 자리 하나를 만든다', () => {
    const raw = [0, 1, 2, 3, 4, 5, 6].map((step) => [127.7, 35 + step / 1000]);
    expect(buildDayRoad(raw, [north(0), north(4), north(6)])).toEqual({
      path: [north(0), north(6)],
      legMidpoints: [north(2), north(5)],
    });
  });

  it('쓸 수 없는 응답이면 null이다', () => {
    expect(buildDayRoad([], [north(0), north(1)])).toBeNull();
  });
});

describe('pickRoadForStops', () => {
  const road = { path: [north(0), north(2)], legMidpoints: [north(1), north(2)] };
  const leg = (fromContentId: string, toContentId: string) => ({
    fromContentId,
    toContentId,
    distanceKm: 1,
    durationMinutes: 1,
  });
  const route: DayRoute = {
    distanceBasis: 'ROAD',
    legs: [leg('a', 'b'), leg('b', 'c')],
    totalDistanceKm: 2,
    totalDurationMinutes: 2,
    road,
  };

  it('장소와 순서가 같으면 도로를 돌려준다', () => {
    expect(pickRoadForStops(route, ['a', 'b', 'c'])).toBe(road);
  });

  it.each([
    ['순서를 바꿈', ['a', 'c', 'b']],
    ['장소를 뺌', ['a', 'c']],
    ['장소를 더함', ['a', 'b', 'c', 'd']],
    ['비었음', []],
  ])('구성이 다르면 옛 도로를 쓰지 않는다: %s', (_name, contentIds) => {
    expect(pickRoadForStops(route, contentIds)).toBeNull();
  });

  it('경로나 도로가 없으면 null이다', () => {
    expect(pickRoadForStops(null, ['a', 'b'])).toBeNull();
    expect(pickRoadForStops({ ...route, road: null }, ['a', 'b', 'c'])).toBeNull();
  });
});
