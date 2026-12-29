import { create } from "zustand";

import { keepInTab, type OwnedDraft, parseTripEdits } from "@/lib/tabDrafts";
import type { Day } from "@/types/itinerary";

interface TripEditState extends OwnedDraft {
  // 일정 id마다 고치던 날들.
  edits: Record<string, Day[]>;
  // 저장을 보내고 답을 기다리는 일정. 그동안 고치면 보낸 것과 달라진다.
  saving: string[];
  // 고치던 것이 있으면 이어서 고친다.
  begin: (id: string, days: Day[]) => void;
  change: (id: string, change: (days: Day[]) => Day[]) => void;
  // 버린 것을 돌려준다. 되돌릴 때 restore에 넘긴다.
  discard: (id: string) => Day[] | null;
  restore: (id: string, days: Day[]) => void;
  // 이미 저장하는 중이면 false다.
  startSaving: (id: string) => boolean;
  endSaving: (id: string, isSaved: boolean) => void;
  reset: () => void;
}

function without(edits: Record<string, Day[]>, id: string) {
  const { [id]: _, ...rest } = edits;
  return rest;
}

/** 저장한 일정을 고치던 내용. 화면을 옮기거나 새로 고쳐도 이 탭에 남는다. */
export const useTripEditStore = create<TripEditState>((set, get) => ({
  edits: {},
  saving: [],
  owner: null,

  claim: (uid) => tabDraft.claim(uid),

  forgetMember: () => tabDraft.forgetMember(),

  begin: (id, days) => {
    const { edits } = get();
    if (!edits[id]) set({ edits: { ...edits, [id]: days } });
  },

  change: (id, change) => {
    const { edits, saving } = get();
    if (!edits[id] || saving.includes(id)) return;
    set({ edits: { ...edits, [id]: change(edits[id]) } });
  },

  discard: (id) => {
    const { edits, saving } = get();
    if (!edits[id] || saving.includes(id)) return null;
    set({ edits: without(edits, id) });
    return edits[id];
  },

  restore: (id, days) => {
    const { edits, saving } = get();
    if (!saving.includes(id)) set({ edits: { ...edits, [id]: days } });
  },

  startSaving: (id) => {
    const { saving } = get();
    if (saving.includes(id)) return false;
    set({ saving: [...saving, id] });
    return true;
  },

  endSaving: (id, isSaved) => {
    const { edits, saving } = get();
    // reset한 뒤에 끝난 저장이다. 그 뒤에 새로 고치던 것을 지우면 안 된다.
    if (!saving.includes(id)) return;
    set({
      edits: isSaved ? without(edits, id) : edits,
      saving: saving.filter((savingId) => savingId !== id),
    });
  },

  reset: () => set({ edits: {}, saving: [] }),

  release: () => {
    get().reset();
    set({ owner: null });
  },
}));

// saving은 남기지 않는다. 답을 받을 수 없어 영영 잠긴다. 고치던 것이 그대로 있으므로 다시
// 저장하면 되고, 이미 저장됐더라도 결과는 같다.
const tabDraft = keepInTab(useTripEditStore, {
  name: "trip-edits",
  groups: [["edits"]],
  pick: ({ edits }) => (Object.keys(edits).length > 0 ? { edits } : null),
  parse: parseTripEdits,
  revive: (kept) => kept,
});
