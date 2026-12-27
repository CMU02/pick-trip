import type { DayRoad, DayRoute, RouteCoordinate } from '../types/route';

// 웹(client/src/lib/geo.ts)과 같은 범위. 위도와 경도 범위가 겹치지 않아서, 응답의 순서가
// 뒤바뀌어 와도 여기서 걸러진다.
const KOREA_BOUNDS = { minLat: 33, maxLat: 39.5, minLng: 124, maxLng: 132.5 };

// 선 굵기가 4px라, 하루가 다 들어오는 배율에서는 이만큼 벗어나도 눈에 보이지 않는다.
const SIMPLIFY_TOLERANCE_METERS = 5;
// WebView에 문자열로 넘기는 양의 상한. 넘으면 허용 오차를 두 배씩 키워 줄인다.
const MAX_ROAD_POINTS = 500;

const EARTH_RADIUS_METERS = 6_371_000;

interface PlanePoint {
  x: number;
  y: number;
}

// 하루에 다니는 범위에서는 평면으로 봐도 오차가 작아, 정점마다 삼각함수를 여러 번 쓰지 않는다.
function toPlane(points: RouteCoordinate[], baseLatitude: number): PlanePoint[] {
  const metersPerDegree = (EARTH_RADIUS_METERS * Math.PI) / 180;
  const longitudeScale = Math.cos((baseLatitude * Math.PI) / 180);
  return points.map((point) => ({
    x: point.longitude * metersPerDegree * longitudeScale,
    y: point.latitude * metersPerDegree,
  }));
}

function distanceBetween(a: PlanePoint, b: PlanePoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function distanceToSegment(point: PlanePoint, start: PlanePoint, end: PlanePoint): number {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared === 0) return distanceBetween(point, start);
  const ratio = ((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSquared;
  const clamped = Math.min(1, Math.max(0, ratio));
  return distanceBetween(point, { x: start.x + dx * clamped, y: start.y + dy * clamped });
}

/**
 * 길찾기 응답의 [경도, 위도] 배열을 좌표 객체로 바꾼다. 하나라도 이상하면 null이다 —
 * 일부만 빼고 이으면 없는 길을 그리게 되므로 직선으로 두는 편이 낫다.
 */
export function parseRoadPath(raw: unknown): RouteCoordinate[] | null {
  if (!Array.isArray(raw)) return null;

  const path: RouteCoordinate[] = [];
  for (const vertex of raw as unknown[]) {
    if (!Array.isArray(vertex)) return null;
    const [longitude, latitude] = vertex as unknown[];
    if (typeof longitude !== 'number' || typeof latitude !== 'number') return null;
    // NaN은 어떤 비교도 참이 아니라서 함께 걸러진다.
    const isInKorea =
      latitude >= KOREA_BOUNDS.minLat &&
      latitude <= KOREA_BOUNDS.maxLat &&
      longitude >= KOREA_BOUNDS.minLng &&
      longitude <= KOREA_BOUNDS.maxLng;
    if (!isInKorea) return null;

    // 구간이 바뀌는 곳은 같은 정점이 두 번 온다.
    const last = path[path.length - 1];
    if (last?.latitude === latitude && last.longitude === longitude) continue;
    path.push({ latitude, longitude });
  }
  return path.length >= 2 ? path : null;
}

/**
 * 하루 전체 도로를 정류지 사이 구간으로 나눈다(정류지 수 - 1개).
 *
 * 정류지마다 따로 가장 가까운 정점을 고르면, 같은 길로 되돌아올 때 나중 정류지가 가는 길의
 * 정점을 잡아 순서가 뒤집힌다. 그래서 순서를 지키는 조합 가운데 떨어진 거리의 합이 가장
 * 작은 것을 고른다. 거의 같은 자리인 두 정류지는 같은 정점을 나눠 가질 수 있고, 그때 구간은
 * 정점 하나짜리가 된다.
 */
export function splitRoadByStops(
  path: RouteCoordinate[],
  stops: RouteCoordinate[],
): RouteCoordinate[][] {
  if (path.length === 0 || stops.length < 2) return [];

  const baseLatitude = path[0].latitude;
  const vertices = toPlane(path, baseLatitude);
  // 길은 첫 정류지에서 시작해 마지막 정류지에서 끝나므로 가운데 정류지만 찾는다.
  const middleStops = toPlane(stops.slice(1, -1), baseLatitude);

  // costs[v]: 지금 정류지까지를 v 이하의 정점에 순서대로 놓았을 때 가장 작은 거리 합
  let costs = vertices.map(() => 0);
  const choices = middleStops.map((stop) => {
    const choice: number[] = [];
    const nextCosts: number[] = [];
    let bestCost = Number.POSITIVE_INFINITY;
    let bestVertex = 0;
    vertices.forEach((vertex, index) => {
      const cost = costs[index] + distanceBetween(vertex, stop);
      if (cost < bestCost) {
        bestCost = cost;
        bestVertex = index;
      }
      nextCosts.push(bestCost);
      choice.push(bestVertex);
    });
    costs = nextCosts;
    return choice;
  });

  const boundaries = [path.length - 1];
  for (let i = choices.length - 1; i >= 0; i--) {
    boundaries.unshift(choices[i][boundaries[0]]);
  }
  boundaries.unshift(0);

  return boundaries
    .slice(0, -1)
    .map((start, index) => path.slice(start, boundaries[index + 1] + 1));
}

/** 선을 따라 잰 길이의 절반 지점. 정점 간격이 고르지 않아 가운데 순번의 정점은 쓸 수 없다. */
export function findRoadMidpoint(path: RouteCoordinate[]): RouteCoordinate {
  const vertices = toPlane(path, path[0].latitude);
  const lengths = vertices
    .slice(1)
    .map((vertex, index) => distanceBetween(vertices[index], vertex));
  let remaining = lengths.reduce((sum, length) => sum + length, 0) / 2;

  for (let i = 0; i < lengths.length; i++) {
    if (lengths[i] > 0 && remaining <= lengths[i]) {
      const ratio = remaining / lengths[i];
      const from = path[i];
      const to = path[i + 1];
      return {
        latitude: from.latitude + (to.latitude - from.latitude) * ratio,
        longitude: from.longitude + (to.longitude - from.longitude) * ratio,
      };
    }
    remaining -= lengths[i];
  }
  return path[path.length - 1];
}

// 더글러스-포이커. 정점이 수천 개일 수 있어 재귀 대신 스택을 쓴다. 남길 정점이 maxPoints를
// 넘으면 어차피 버릴 결과라 끝까지 계산하지 않고 null을 돌려준다.
function simplifyWithTolerance(
  path: RouteCoordinate[],
  vertices: PlanePoint[],
  tolerance: number,
  maxPoints: number,
): RouteCoordinate[] | null {
  const kept = new Set([0, path.length - 1]);
  const ranges: [number, number][] = [[0, path.length - 1]];

  for (let range = ranges.pop(); range; range = ranges.pop()) {
    const [start, end] = range;
    let farthest = -1;
    let farthestDistance = tolerance;
    for (let i = start + 1; i < end; i++) {
      const distance = distanceToSegment(vertices[i], vertices[start], vertices[end]);
      if (distance > farthestDistance) {
        farthest = i;
        farthestDistance = distance;
      }
    }
    if (farthest !== -1) {
      kept.add(farthest);
      if (kept.size > maxPoints) return null;
      ranges.push([start, farthest], [farthest, end]);
    }
  }
  return path.filter((_, index) => kept.has(index));
}

/** 모양을 지키면서 정점을 솎는다. 시작·끝 정점은 항상 남는다. */
export function simplifyRoadPath(
  path: RouteCoordinate[],
  maxPoints: number = MAX_ROAD_POINTS,
): RouteCoordinate[] {
  if (path.length <= 2) return path;
  const vertices = toPlane(path, path[0].latitude);
  const limit = Math.max(2, maxPoints);
  let tolerance = SIMPLIFY_TOLERANCE_METERS;
  let simplified = simplifyWithTolerance(path, vertices, tolerance, limit);
  while (!simplified) {
    tolerance *= 2;
    simplified = simplifyWithTolerance(path, vertices, tolerance, limit);
  }
  return simplified;
}

// 소수점 6자리면 0.1m라, 응답의 14자리를 다 넘길 필요가 없다.
function roundCoordinate({ latitude, longitude }: RouteCoordinate): RouteCoordinate {
  return { latitude: Number(latitude.toFixed(6)), longitude: Number(longitude.toFixed(6)) };
}

/** 길찾기 응답의 path를 지도에 그릴 형태로 바꾼다. 쓸 수 없는 응답이면 null(직선으로 그린다). */
export function buildDayRoad(rawPath: unknown, stops: RouteCoordinate[]): DayRoad | null {
  const path = parseRoadPath(rawPath);
  if (!path || stops.length < 2) return null;
  return {
    path: simplifyRoadPath(path).map(roundCoordinate),
    // 솎은 뒤에 나누면 정류지 옆 정점이 이미 빠졌을 수 있어 원본으로 나눈다.
    legMidpoints: splitRoadByStops(path, stops).map(findRoadMidpoint).map(roundCoordinate),
  };
}

/**
 * 지금 지도에 찍힌 장소들의 도로일 때만 돌려준다. 순서를 바꾸거나 장소를 뺀 직후 다른 구성의
 * 경로가 들어와도 옛 길을 그리지 않게 한다.
 */
export function pickRoadForStops(route: DayRoute | null, contentIds: string[]): DayRoad | null {
  if (!route?.road || route.legs.length !== contentIds.length - 1) return null;
  const isSameOrder = route.legs.every(
    (leg, index) =>
      leg.fromContentId === contentIds[index] && leg.toContentId === contentIds[index + 1],
  );
  return isSameOrder ? route.road : null;
}
