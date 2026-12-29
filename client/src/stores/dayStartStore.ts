import { create } from "zustand";

import { keepInTab, type OwnedDraft, parseDayStarts } from "@/lib/tabDrafts";
import type { DamiTrip } from "@/types/dami";

interface DayStartState extends OwnedDraft {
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

/** 둘째 날부터의 출발 시각. 화면을 옮기거나 새로 고쳐도 이 탭에 남는다. */
export const useDayStartStore = create<DayStartState>((set, get) => ({
  tripKey: "",
  times: [],
  owner: null,
  claim: (uid) => tabDraft.claim(uid),
  forgetMember: () => tabDraft.forgetMember(),
  set: (tripKey, times) => set({ tripKey, times }),
  reset: () => set({ tripKey: "", times: [] }),
  release: () => {
    get().reset();
    set({ owner: null });
  },
}));

const tabDraft = keepInTab(useDayStartStore, {
  name: "day-start",
  groups: [["tripKey", "times"]],
  pick: ({ tripKey, times }) => (times.length > 0 ? { tripKey, times } : null),
  parse: parseDayStarts,
  revive: (kept) => kept,
});
