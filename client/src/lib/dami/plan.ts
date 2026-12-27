import { tripRegionOf } from "@/lib/dami/snapshot";
import type { DamiSnapshot } from "@/types/dami";
import type { ItineraryGenerateRequest } from "@/types/itinerary";

// 정한 조건으로 일정을 바로 만드는 주소. 지역이나 날짜가 없으면 null이다.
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

// 주소로 넘길 수 없는 조건. laterStartTimes는 둘째 날부터의 출발 시각이다.
export function planOptions(
  snapshot: DamiSnapshot,
  laterStartTimes: (string | null)[] = [],
): ItineraryGenerateRequest {
  const { travelModes, departTime } = snapshot.trip;
  const region = tripRegionOf(snapshot);
  // 다른 지역의 장소는 만들기 전에 바구니에서 빠진다. 바구니에 없는 출발지를 보내면
  // 서버가 거절한다.
  const start = snapshot.basket.find(
    (item) => item.isStart && item.content.region === region,
  );
  const dayStartTimes = [departTime, ...laterStartTimes];
  return {
    mode: "STRICT",
    travelModes: travelModes.length > 0 ? travelModes : ["CAR"],
    ...(start && { startContentId: start.content.id }),
    ...(dayStartTimes.some((time) => time !== null) && { dayStartTimes }),
  };
}

export function loginHref(next: string): string {
  return `/login?next=${encodeURIComponent(next)}`;
}
