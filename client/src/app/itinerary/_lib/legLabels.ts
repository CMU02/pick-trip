import { haversineKm } from "@/lib/geo";
import { formatDistanceKm, formatTravelMinutes } from "@/lib/itinerary";
import {
  hasUnknownTravel,
  isSavedWithCarTimes,
  legMinutes,
} from "@/lib/itineraryTravel";
import type { Day, TravelMode } from "@/types/itinerary";
import type { ItineraryMapDay, RouteSegment } from "@/types/map";

const straightLabel = (km: number) =>
  `직선 약 ${Math.max(0.1, km).toFixed(1)}km`;

// 길찾기 결과는 이동 수단과 상관없이 자동차 길이다. 대중교통 안에서 대중교통 시간처럼
// 읽히지 않게 밝혀 적는다.
function roadLabel(
  { distanceMeters, durationSeconds }: RouteSegment,
  travelMode: TravelMode,
  timedMinutes: number | null,
): string {
  const minutes = formatTravelMinutes(
    timedMinutes ?? Math.round(durationSeconds / 60),
  );
  const distance = formatDistanceKm(distanceMeters / 1000);
  if (travelMode === "CAR") {
    return `차로 ${[minutes, distance].filter(Boolean).join(" · ")}`;
  }
  return [distance && `도로 ${distance}`, minutes && `차로 약 ${minutes}`]
    .filter(Boolean)
    .join(" · ");
}

/** 고친 날의 시각에 붙일 말. 이동 시간까지 맞으면 null이다. */
export function timeNoteOf(
  day: Day,
  mapDay: ItineraryMapDay | undefined,
  travelMode: TravelMode,
): string | null {
  if (hasUnknownTravel(day, mapDay)) {
    return "이동 시간을 모르는 구간은 빼고 이은 시각이에요";
  }
  if (travelMode === "CAR") return null;
  const isRetimed = day.items.some((item, i) => i > 0 && item.excludesTravel);
  return isRetimed || isSavedWithCarTimes(day, mapDay)
    ? "바꾼 곳부터는 자동차로 갈 때의 시각이에요"
    : null;
}

/** 장소마다 다음 장소까지의 이동. 둘 중 한 곳의 위치라도 모르면 null이다. */
export function legLabels(
  day: Day,
  mapDay: ItineraryMapDay | undefined,
  travelMode: TravelMode | undefined,
): (string | null)[] {
  const { items } = day;
  const points = mapDay?.points ?? [];
  // 대중교통은 시각표가 자동차 시간이 아니라 길찾기 시간을 그대로 밝혀 적는다.
  const minutes =
    travelMode === "TRANSIT" ? [] : legMinutes(day, mapDay, travelMode);
  const indexOf = (number: number) =>
    points.findIndex((point, index) => (point.number ?? index + 1) === number);
  return items.map((_, index) => {
    const from = indexOf(index + 1);
    const to = indexOf(index + 2);
    if (index === items.length - 1 || from < 0 || to < 0) return null;
    const segment = mapDay?.route?.segments[from];
    return segment
      ? roadLabel(segment, travelMode ?? "CAR", minutes[index] ?? null)
      : straightLabel(haversineKm(points[from], points[to]));
  });
}

/** 이동 시간을 모르는 날의 거리. 위치를 모르는 곳이 있으면 전체보다 짧아 null이다. */
export function dayDistanceLabel(
  { items }: Day,
  mapDay: ItineraryMapDay | undefined,
): string | null {
  const points = mapDay?.points ?? [];
  if (points.length < 2 || points.length !== items.length) return null;
  if (mapDay?.route) {
    const km = formatDistanceKm(mapDay.route.totalDistanceMeters / 1000);
    return km && `도로 ${km}`;
  }
  return straightLabel(
    points
      .slice(1)
      .reduce(
        (sum, point, index) => sum + haversineKm(points[index], point),
        0,
      ),
  );
}
