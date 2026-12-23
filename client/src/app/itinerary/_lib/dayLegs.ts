import type { Day, TravelMode } from "@/types/itinerary";
import type { ItineraryMapDay, RouteSegment } from "@/types/map";

/**
 * 장소 사이마다 넣을 이동 구간. 넣을 수 없으면 null.
 *
 * Kakao 실도로 길찾기는 자동차 전용이라 CAR에서만 쓴다. TRANSIT은 구간별 도보/버스
 * 분류 데이터가 없어 하루 합계만 보여준다. segments는 좌표가 해석된 지점 사이
 * 구간이라, 좌표가 빠진 장소가 있으면 장소 순서와 어긋나므로 쓰지 않는다.
 */
export function alignedSegments(
  day: Day,
  mapDay: ItineraryMapDay | undefined,
  travelMode: TravelMode,
): RouteSegment[] | null {
  if (travelMode !== "CAR" || !mapDay?.route) return null;
  return mapDay.points.length === day.items.length
    ? mapDay.route.segments
    : null;
}
