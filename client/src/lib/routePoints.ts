import type { Item } from "@/types/itinerary";
import type { LatLng, RoutePoint } from "@/types/map";

/**
 * 하루의 장소 → 지도에 찍을 지점. 좌표가 없는 곳은 빼지만 번호는 차지하게 해,
 * 핀과 구간 목록의 번호가 시간표와 어긋나지 않는다.
 */
export function toRoutePoints(
  items: Item[],
  coordOf: (contentId: string) => LatLng | null | undefined,
): RoutePoint[] {
  return items.flatMap(({ contentId, title }, index) => {
    const coord = coordOf(contentId);
    return coord ? [{ ...coord, contentId, title, number: index + 1 }] : [];
  });
}
