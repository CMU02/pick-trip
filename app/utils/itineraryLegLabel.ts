import type { TravelMode } from '../types/itinerary';

interface LegLabelInput {
  distanceKm: number;
  // 카카오 자동차 경로로 구한 소요 시간(분). 직선거리 폴백이면 null.
  durationMinutes: number | null;
  // ROAD: 카카오 실도로 거리, STRAIGHT: 좌표로 잰 직선거리.
  basis: 'ROAD' | 'STRAIGHT';
  // 지금 보는 안의 이동수단. 게스트 일정처럼 모르면 null.
  travelMode: TravelMode | null;
}

// 타임라인 이동 구간 문구. 구간 거리·시간은 이동수단과 상관없이 늘 카카오 "자동차" 경로라,
// 자동차 안이 아니면 시간 앞에 "차로"를 붙여 대중교통 시간처럼 읽히지 않게 한다.
// 시간은 교통 상황에 따라 달라지는 예상값이라 "약"을 붙이고, 직선거리는 "직선 약"으로 밝힌다.
export function formatLegLabel({
  distanceKm,
  durationMinutes,
  basis,
  travelMode,
}: LegLabelInput): string {
  const km = `${distanceKm.toFixed(1)}km`;
  if (basis === 'STRAIGHT') return `직선 약 ${km}`;
  const isCar = travelMode === 'CAR';
  const distance = isCar ? `차로 ${km}` : `도로 ${km}`;
  if (durationMinutes == null) return distance;
  return `${distance} · ${isCar ? '' : '차로 '}약 ${durationMinutes}분`;
}

// 하루라도 장소가 2곳 이상 있어야 동선 지도를 그릴 수 있다.
export function hasDayWithRoute(stops: { day: number }[]): boolean {
  const countByDay = new Map<number, number>();
  for (const stop of stops) countByDay.set(stop.day, (countByDay.get(stop.day) ?? 0) + 1);
  return [...countByDay.values()].some((count) => count >= 2);
}

interface DayDistanceInput {
  // 카카오 경로 조회 결과의 하루 총거리. 아직 없으면 null.
  routeKm: number | null;
  // 실도로(ROAD) 거리인지. false면 직선거리 폴백(STRAIGHT)이다.
  isRoad: boolean;
  // 좌표로 잰 구간 직선거리들. 장소 정보를 못 불러온 구간은 빠져 있다.
  straightHopKms: number[];
  stopCount: number;
}

// 일차 요약 줄의 거리 문구. 장소가 2곳 미만이거나, 경로가 없는데 좌표로 잴 수 없는 구간이 하나라도
// 있으면(장소 정보를 아직 못 불러옴) 부분 합이나 0km를 보여 주지 않고 null을 돌려준다.
export function formatDayDistance({
  routeKm,
  isRoad,
  straightHopKms,
  stopCount,
}: DayDistanceInput): string | null {
  if (stopCount < 2) return null;
  if (routeKm != null) return `${isRoad ? '' : '직선 약 '}${routeKm.toFixed(1)}km`;
  if (straightHopKms.length !== stopCount - 1) return null;
  const total = straightHopKms.reduce((sum, km) => sum + km, 0);
  return `직선 약 ${total.toFixed(1)}km`;
}
