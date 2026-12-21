import type { Content, ContentCategory } from '../types/content';

// 지도 홈에서 쓰는 순수 계산. 지도 WebView가 알려 준 화면 범위와 앱이 불러온 장소만으로 계산한다.

export interface MapBounds {
  south: number;
  west: number;
  north: number;
  east: number;
}

export interface CategoryCount {
  // null은 상위 분류 밖을 묶은 "그 외"
  category: ContentCategory | null;
  count: number;
}

export interface PlaceSummary {
  total: number;
  groups: CategoryCount[];
}

type Point = Pick<Content, 'latitude' | 'longitude'>;

export function isInBounds(point: Point, bounds: MapBounds): boolean {
  return (
    point.latitude >= bounds.south &&
    point.latitude <= bounds.north &&
    point.longitude >= bounds.west &&
    point.longitude <= bounds.east
  );
}

// 지도에 보이는 장소를 분류별로 센다. bounds가 없으면(지도를 못 띄움) 불러온 장소 전체를 센다.
// 분류가 maxGroups보다 많으면 많은 순으로 maxGroups - 1개만 두고 나머지는 "그 외"로 묶는다.
export function summarizePlaces(
  places: Pick<Content, 'latitude' | 'longitude' | 'category'>[],
  bounds: MapBounds | null,
  maxGroups = 4,
): PlaceSummary {
  const visible = bounds ? places.filter((p) => isInBounds(p, bounds)) : places;
  const counts = new Map<ContentCategory, number>();
  for (const place of visible) counts.set(place.category, (counts.get(place.category) ?? 0) + 1);
  const sorted: CategoryCount[] = [...counts.entries()]
    .map(([category, count]) => ({ category, count }))
    .sort((a, b) => b.count - a.count);
  if (sorted.length <= maxGroups) return { total: visible.length, groups: sorted };
  const head = sorted.slice(0, maxGroups - 1);
  const rest = sorted.slice(maxGroups - 1).reduce((sum, g) => sum + g.count, 0);
  return { total: visible.length, groups: [...head, { category: null, count: rest }] };
}

// "당일치기" / "1박 2일"
export function tripSpanLabel(nights: number): string {
  return nights <= 0 ? '당일치기' : `${nights}박 ${nights + 1}일`;
}

// 여행 시작일까지 남은 날. 오늘이면 D-DAY, 이미 시작했으면 null(배지를 숨긴다).
// 시각은 무시하고 로컬 날짜만 비교한다.
export function dDayLabel(startDate: Date, today: Date): string | null {
  const start = Date.UTC(startDate.getFullYear(), startDate.getMonth(), startDate.getDate());
  const now = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const days = Math.round((start - now) / 86_400_000);
  if (days < 0) return null;
  return days === 0 ? 'D-DAY' : `D-${days}`;
}

// 하단(요약 카드·질문 입력창)을 키보드 위로 올릴지. 질문 입력창이 띄운 키보드에만 올린다.
// 앱 바 검색이 띄운 키보드에 함께 올라가면 펼친 요약 카드가 지도 컨트롤과 검색창까지 가린다.
// 검색을 닫은 뒤에도 그 키보드가 내려갈 때까지(searchKeyboardLingering)는 올리지 않아야 한 번 튀어 오르지 않는다.
// 지도는 홈 탭 안에 남아 있으므로, 홈 탭이 안 보일 때(다른 탭의 키보드)는 올리지 않는다.
export function bottomAvoidsKeyboard({
  screenFocused,
  askFocused,
  searchOpen,
  searchKeyboardLingering,
}: {
  screenFocused: boolean;
  askFocused: boolean;
  searchOpen: boolean;
  searchKeyboardLingering: boolean;
}): boolean {
  if (!screenFocused) return false;
  return askFocused || (!searchOpen && !searchKeyboardLingering);
}
