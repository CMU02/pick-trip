import { create } from "zustand";

import type { ItineraryMapSnapshot } from "@/types/map";

const STORAGE_KEY = "pick-trip-itinerary-maps";
// 스냅샷은 폴리라인 좌표 때문에 건당 수십 KB가 될 수 있어 상한을 둔다.
const MAX_ENTRIES = 20;

type SnapshotMap = Record<string, ItineraryMapSnapshot>;

interface ItineraryMapSnapshotState {
  snapshots: SnapshotMap;
  hydrated: boolean;
  hydrate: () => void;
  set: (itineraryId: string, snapshot: ItineraryMapSnapshot) => void;
  remove: (itineraryId: string) => void;
  // 저장 목록에 없는 itineraryId 스냅샷을 정리한다.
  pruneTo: (keepIds: string[]) => void;
}

function byRecent(snapshots: SnapshotMap): [string, ItineraryMapSnapshot][] {
  return Object.entries(snapshots).sort((a, b) => b[1].savedAt - a[1].savedAt);
}

// 저장돼 있는 스냅샷. 없거나 손상됐으면 빈 값, 저장소를 쓸 수 없으면 null.
function readStored(): SnapshotMap | null {
  let stored: string | null;
  try {
    stored = localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(stored ?? "{}");
    const isMap =
      typeof parsed === "object" && parsed !== null && !Array.isArray(parsed);
    return isMap ? (parsed as SnapshotMap) : {};
  } catch {
    return {};
  }
}

function persist(snapshots: SnapshotMap) {
  const entries = byRecent(snapshots);
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(Object.fromEntries(entries.slice(0, MAX_ENTRIES))),
    );
  } catch {
    // 용량 초과 등: 오래된 절반만 남겨 재시도. 그래도 실패하면 포기(조회 시 라이브 폴백).
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(
          Object.fromEntries(entries.slice(0, Math.floor(MAX_ENTRIES / 2))),
        ),
      );
    } catch {
      // no-op
    }
  }
}

export const useItineraryMapSnapshotStore = create<ItineraryMapSnapshotState>(
  (set, get) => ({
    snapshots: {},
    hydrated: false,

    hydrate: () => {
      if (get().hydrated) return;
      set({ snapshots: readStored() ?? get().snapshots, hydrated: true });
    },

    // 쓰기는 저장돼 있던 것을 다시 읽고 한다. 메모리에 있는 것만 쓰면 아직 읽지
    // 않았거나 다른 탭이 저장한 스냅샷이 사라진다.
    set: (itineraryId, snapshot) => {
      const current = readStored() ?? get().snapshots;
      const next = { ...current, [itineraryId]: snapshot };
      persist(next);
      // persist 가 상한을 적용하므로, 스토어 상태도 저장된 것과 맞춘다.
      set({
        snapshots: Object.fromEntries(byRecent(next).slice(0, MAX_ENTRIES)),
        hydrated: true,
      });
    },

    remove: (itineraryId) => {
      const current = readStored() ?? get().snapshots;
      const { [itineraryId]: removed, ...rest } = current;
      if (removed) persist(rest);
      set({ snapshots: rest, hydrated: true });
    },

    pruneTo: (keepIds) => {
      const keep = new Set(keepIds);
      const current = readStored() ?? get().snapshots;
      const next = Object.fromEntries(
        Object.entries(current).filter(([id]) => keep.has(id)),
      );
      if (Object.keys(next).length === Object.keys(current).length) return;
      persist(next);
      set({ snapshots: next });
    },
  }),
);
