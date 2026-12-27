// 콘텐츠 두 곳 사이의 거리가 어떤 방식으로 산출됐는지. 백엔드 nearby API
// (NearbyContentResponse.DistanceBasis)와 같은 이름·같은 의미를 쓴다.
// - ROAD: 카카오 모빌리티 길찾기로 계산한 실제 자동차 도로 거리
// - STRAIGHT: 좌표 사이 직선(하버사인) 거리. 도로거리 조회 불가/실패 시 폴백
export type DistanceBasis = 'ROAD' | 'STRAIGHT';

export interface RouteLeg {
  fromContentId: string;
  toContentId: string;
  distanceKm: number;
  // STRAIGHT 기준이면 소요 시간을 알 수 없으므로 null.
  durationMinutes: number | null;
}

// 길찾기 응답은 [경도, 위도] 배열이다. 순서를 헷갈리지 않게 이름 붙은 좌표로 바꿔 쓴다.
export interface RouteCoordinate {
  latitude: number;
  longitude: number;
}

export interface DayRoad {
  // 하루 전체를 잇는 도로 정점(화면에 그리려고 솎은 것)
  path: RouteCoordinate[];
  // legs와 같은 순서·같은 개수. 그 구간 도로의 가운데로, 거리 라벨을 둘 자리다.
  legMidpoints: RouteCoordinate[];
}

export interface DayRoute {
  distanceBasis: DistanceBasis;
  legs: RouteLeg[];
  totalDistanceKm: number;
  totalDurationMinutes: number | null;
  // 도로를 그릴 수 없으면 null이고 장소를 직선으로 잇는다. STRAIGHT는 항상 null이다.
  road: DayRoad | null;
}
