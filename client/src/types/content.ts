import type { IconName } from "@/components/ui/icon";
import type { Region } from "@/types/region";

export type ContentCategory =
  | "FOOD"
  | "FESTIVAL"
  | "ATTRACTION"
  | "CULTURE"
  | "NATURE"
  | "EXPERIENCE";

export const CATEGORY_LABELS: Record<ContentCategory, string> = {
  FOOD: "음식",
  FESTIVAL: "축제",
  ATTRACTION: "관광지",
  CULTURE: "문화",
  NATURE: "자연",
  EXPERIENCE: "체험",
};

// 카테고리 필터 칩에서 라벨 앞에 붙는 아이콘.
// pick-trip-app(Ionicons)이 쓰는 이름과 모양을 그대로 맞춘다.
export const CATEGORY_ICONS: Record<ContentCategory, IconName> = {
  FOOD: "restaurant-outline",
  FESTIVAL: "sparkles-outline",
  ATTRACTION: "compass-outline",
  CULTURE: "library-outline",
  NATURE: "leaf-outline",
  EXPERIENCE: "color-palette-outline",
};

// 카테고리를 노출하는 모든 곳(필터 칩 · 그룹 헤더 · 다중 선택 정렬)이 따르는
// 단일 순서. 라벨/아이콘 맵의 키 순서에 의존하지 않도록 명시적으로 고정한다.
export const CONTENT_CATEGORY_ORDER = [
  "FOOD",
  "FESTIVAL",
  "ATTRACTION",
  "CULTURE",
  "NATURE",
  "EXPERIENCE",
] as const satisfies readonly ContentCategory[];

// 기존 소비처가 쓰던 mutable 배열. 순서는 CONTENT_CATEGORY_ORDER 하나가 결정한다.
export const CONTENT_CATEGORIES: ContentCategory[] = [
  ...CONTENT_CATEGORY_ORDER,
];

// 지역 × 카테고리 콘텐츠 수. 백엔드 /api/v1/contents를 지역별로 끝까지
// 페이지네이션하며 아이템 category 필드를 직접 집계한 2026-08-30 실측치.
// 카테고리는 백엔드가 클라이언트 필터가 없어 목록 헤더에서 "이 카테고리 전체
// N개" 문구를 동적으로 못 만든다 — 홈 히어로 CONTENT_COUNT·QuickCategoryRow와
// 같은 성격의 정적 값이다. TourAPI 카탈로그 변동으로 흔들리면 수동 갱신한다.
// 합계 413 (하동 190 + 영주 145 + 예천 78).
export const CATEGORY_COUNT_BY_REGION: Record<
  Region,
  Record<ContentCategory, number>
> = {
  HADONG: {
    FOOD: 52,
    FESTIVAL: 3,
    ATTRACTION: 23,
    CULTURE: 47,
    NATURE: 26,
    EXPERIENCE: 39,
  },
  YEONGJU: {
    FOOD: 44,
    FESTIVAL: 4,
    ATTRACTION: 31,
    CULTURE: 41,
    NATURE: 13,
    EXPERIENCE: 12,
  },
  YECHEON: {
    FOOD: 16,
    FESTIVAL: 2,
    ATTRACTION: 14,
    CULTURE: 29,
    NATURE: 11,
    EXPERIENCE: 6,
  },
};

/** 선택한 지역들에서 선택한 카테고리들의 정적 콘텐츠 수 합. */
export function categoryCountFor(
  categories: ContentCategory[],
  regions: Region[],
): number {
  let sum = 0;
  for (const region of regions) {
    for (const category of categories) {
      sum += CATEGORY_COUNT_BY_REGION[region]?.[category] ?? 0;
    }
  }
  return sum;
}

// 카테고리별 배지 색상 (참고 디자인의 카테고리 컬러 매핑을 6개 카테고리로 확장)
export const CATEGORY_BADGE_CLASSES: Record<ContentCategory, string> = {
  FOOD: "bg-amber-50 text-amber-700",
  FESTIVAL: "bg-purple-50 text-purple-700",
  ATTRACTION: "bg-teal-50 text-teal-700",
  CULTURE: "bg-indigo-50 text-indigo-700",
  NATURE: "bg-green-50 text-green-700",
  EXPERIENCE: "bg-blue-50 text-blue-700",
};

// 관광객수 지표 출처. 지역 통계가 없으면 자체 프록시(바구니에 담긴 횟수)로
// 대체한다. 폴백 순서: 지역 통계 → 자체 프록시 → null(콘텐츠에 visitorStats
// 자체가 없음).
export type VisitorStatsSource =
  | "한국관광공사 지역별 방문자수"
  | "PickTrip 내부 지표";

// 콘텐츠 관광객수. 개별 장소 단위 관광객수를 주는 공개 데이터가 없어, 지역
// (시군구) 단위 통계를 그 지역 모든 콘텐츠에 같은 값으로 내려주거나 자체
// 프록시로 대체한다 — 항상 지역 기준 근사값이다(UI에 이 점을 표시해야 함).
export interface VisitorStats {
  // 기간 누적 방문자수. 자체 프록시일 때는 그 콘텐츠가 바구니에 담긴 횟수.
  totalVisitors: number;
  // 일평균 방문자수. 자체 프록시일 때는 null.
  dailyAverageVisitors: number | null;
  // 집계 기간 (예: "2026-07~2026-08"). 자체 프록시일 때는 null.
  period: string | null;
  source: VisitorStatsSource;
  // 기준일 "yyyy-MM-dd".
  baseDate: string;
  // 개별 장소 단위 실측이 아니라 항상 true.
  approximate: true;
}

export interface Content {
  id: string;
  name: string;
  region: Region;
  // 목록/상세 조회 API가 아직 내려주지 않는 필드라 선택값으로 둔다.
  category?: ContentCategory;
  imageUrl: string | null;
  address: string;
  summary?: string;
  indoor?: boolean;
  // 대형마트처럼 여행지로 보기 어려운 매장. 목록 응답에만 있다. 추천에서 빼고 지도에서
  // 흐리게 그린다.
  everydayStore?: boolean;
  // 탐색 목록과 담이가 알려 준 장소에만 있다. 바구니에 담으면 함께 남는다.
  latitude?: number;
  longitude?: number;
  // 찜 목록(favoriteToContent)에서만 채워지는 ISO 문자열 — 찜한 시각순
  // 정렬(src/lib/favorites.ts)에 쓴다. 다른 출처(탐색·바구니 등)의
  // Content에는 없다.
  createdAt?: string;
  // v2: 목록/상세 응답의 각 콘텐츠에 붙는다. 지표 조회가 실패하거나 지역
  // 통계·프록시 모두 없으면 null.
  visitorStats?: VisitorStats | null;
  // 서버가 정한 기본 머무는 시간(분). 목록과 요약 응답에만 있고, 상세와 주변 응답에는
  // 없다.
  defaultStayMinutes?: number | null;
}

export interface ContentDetail extends Content {
  operatingHours: string | null;
  closedDay: string | null;
  parking: boolean | null;
  stayDuration: string | null;
  reservationRequired: boolean | null;
  dataSource: string | null;
  imageUrls: string[];
  // 위경도. 백엔드가 TourAPI mapy/mapx 에서 채우며, 원본이 비면 0 이 온다
  // (유효성 판단은 src/lib/geo.ts isValidKoreaCoord 가 담당).
  latitude: number;
  longitude: number;
}

export interface ContentsResponse {
  contents: Content[];
  total: number;
}

// distanceKm 산출 기준. ROAD는 Kakao 길찾기로 잰 실제 자동차 도로 거리,
// STRAIGHT는 길찾기 실패 시 폴백한 직선(Haversine) 거리.
export type NearbyDistanceBasis = "ROAD" | "STRAIGHT";

// 주변 콘텐츠 조회 소스. LOCAL은 로컬 적재분, TOURAPI는 로컬에 기준 콘텐츠나
// 주변 행이 없어 TourAPI 위치 검색으로 폴백한 경우. 화면에는 노출하지 않고
// 데이터 출처 구분용으로만 들고 있는다.
export type NearbySource = "LOCAL" | "TOURAPI";

// GET /api/v1/contents/{id}/nearby 한 항목. 기준 콘텐츠 좌표에서의 거리
// (distanceKm, km)와 자기 좌표를 함께 들고 온다. 목록/상세와 달리 이 응답은
// category·좌표를 항상 채워주므로 좌표는 필수값으로 둔다.
export interface NearbyContent extends Content {
  // TourAPI contentTypeId (상세 카테고리 매핑용). 응답에 없으면 생략.
  contentTypeId?: string;
  latitude: number;
  longitude: number;
  distanceKm: number;
  // 자동차 소요 시간(분). distanceBasis가 "STRAIGHT"면 없다.
  durationMinutes?: number;
  distanceBasis: NearbyDistanceBasis;
}

export interface NearbyContentsResponse {
  originContentId: string;
  // 서버가 클램프한 실제 반경(km). 요청값과 다를 수 있다.
  radiusKm: number;
  source: NearbySource;
  contents: NearbyContent[];
}
