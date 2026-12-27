import { create } from "zustand";

import type { DamiTrip } from "@/types/dami";

interface DayStartState {
  // 이 시각을 정한 여행. 지금 여행과 다르면 없는 것으로 친다.
  tripKey: string;
  // [0]이 둘째 날이다. 첫째 날은 여행의 departTime에 있다.
  times: (string | null)[];
  set: (tripKey: string, times: (string | null)[]) => void;
  reset: () => void;
}

export function tripKeyOf({ region, tripDate }: DamiTrip): string {
  return [region, tripDate?.startDate, tripDate?.nights].join("|");
}

/** 둘째 날부터의 출발 시각. 새로고침하면 사라진다. */
export const useDayStartStore = create<DayStartState>((set) => ({
  tripKey: "",
  times: [],
  set: (tripKey, times) => set({ tripKey, times }),
  reset: () => set({ tripKey: "", times: [] }),
}));
