import { haversineKm } from "@/lib/geo";
import { minutesToTime } from "@/lib/itinerary";
import type { LatLng } from "@/types/map";

// 서버는 이동 시간을 일정을 만들 때만 계산한다. 지어내지 않고 머무는 시간만 잇고,
// 장소 사이는 직선거리만 따로 준다.

interface BasketTimelineInput {
  id: string;
  // 모르면 null이고 시간 계산에서 빠진다.
  stayMinutes: number | null;
  coordinate: LatLng | null;
}

export interface BasketTimelineStop {
  id: string;
  // 머물기 시작하는 시각(자정부터의 분). 머무는 시간을 모르면 null.
  startMinutes: number | null;
  // 바로 앞 장소에서 오는 직선거리. 첫 장소이거나 한쪽 좌표를 모르면 null.
  straightKmFromPrevious: number | null;
}

export interface BasketTimeline {
  stops: BasketTimelineStop[];
  // 마지막 장소에서 끝나는 시각(자정부터의 분).
  endMinutes: number;
  totalStayMinutes: number;
}

export function buildBasketTimeline(
  startMinutes: number,
  items: BasketTimelineInput[],
): BasketTimeline {
  let cursor = startMinutes;
  const stops = items.map(
    ({ id, stayMinutes, coordinate }, index): BasketTimelineStop => {
      const previous = items[index - 1]?.coordinate ?? null;
      const stop = {
        id,
        startMinutes: stayMinutes === null ? null : cursor,
        straightKmFromPrevious:
          previous && coordinate ? haversineKm(previous, coordinate) : null,
      };
      cursor += stayMinutes ?? 0;
      return stop;
    },
  );
  return { stops, endMinutes: cursor, totalStayMinutes: cursor - startMinutes };
}

/** "HH:MM". 하루를 벗어나면 앞 시각처럼 보이지 않게 null이다. */
export function formatClockWithinDay(minutes: number): string | null {
  return minutes < 0 || minutes >= 24 * 60 ? null : minutesToTime(minutes);
}
