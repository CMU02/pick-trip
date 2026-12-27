import { sameSnapshot } from "@/lib/dami/snapshot";
import { loadTrips } from "@/lib/dami/tripStorage";
import { latestBasketItems } from "@/stores/basketStore";
import { useDamiStore } from "@/stores/damiStore";
import type { DamiSnapshot, DamiTrip } from "@/types/dami";

/** 지난 날짜로는 일정을 만들 수 없어 정하지 않은 것으로 본다. loadTrips와 같은 규칙이다. */
export function withoutPastDate(trip: DamiTrip, today: string): DamiTrip {
  return trip.tripDate && trip.tripDate.startDate < today
    ? { ...trip, tripDate: null, departTime: null }
    : trip;
}

const sameTrip = (a: DamiTrip, b: DamiTrip) =>
  sameSnapshot({ trip: a, basket: [] }, { trip: b, basket: [] });

/** 다른 탭에서 바꾼 여행 조건과 바구니를 함께 읽어 화면에 맞춘다. */
export function readSavedPlan(today: string): DamiSnapshot {
  const saved = loadTrips(today);
  const shown = useDamiStore.getState();
  if (
    !sameTrip(saved.trip, shown.trip) ||
    !sameTrip(saved.basketTrip, shown.basketTrip)
  ) {
    useDamiStore.setState(saved);
  }
  return { trip: saved.basketTrip, basket: latestBasketItems() };
}
