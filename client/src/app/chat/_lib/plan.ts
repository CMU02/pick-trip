import { tripRegionOf } from "@/lib/dami/snapshot";
import type { DamiSnapshot } from "@/types/dami";
import {
  ALL_TRAVEL_MODES,
  type ItineraryGenerateRequest,
} from "@/types/itinerary";

// 담이와 정한 조건으로 일정을 바로 만드는 주소. 지역이나 날짜가 없으면 null이다.
export function planHref(snapshot: DamiSnapshot): string | null {
  const region = tripRegionOf(snapshot);
  const { tripDate, companion, styles } = snapshot.trip;
  if (!region || !tripDate) return null;
  const query = new URLSearchParams({
    regions: region,
    startDate: tripDate.startDate,
    nights: String(tripDate.nights),
    companions: [...(companion ? [companion] : []), ...styles].join(","),
    resume: "1",
  });
  return `/itinerary?${query}`;
}

// 주소로 넘길 수 없는 조건. 이동수단을 정하지 않았으면 일정 화면처럼 모두 비교한다.
export function planOptions(snapshot: DamiSnapshot): ItineraryGenerateRequest {
  const { travelModes, departTime } = snapshot.trip;
  return {
    travelModes: travelModes.length > 0 ? travelModes : ALL_TRAVEL_MODES,
    ...(departTime ? { dayStartTimes: [departTime] } : {}),
  };
}

export function loginHref(next: string): string {
  return `/login?next=${encodeURIComponent(next)}`;
}
