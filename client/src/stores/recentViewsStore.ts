import { create } from "zustand";

import type { Content } from "@/types/content";

const STORAGE_KEY = "pick-trip-recent-views";
// 지금 남아 있는 기록의 주인인 회원 uid. 비회원이 본 것만 있거나 비어 있으면 없다.
const OWNER_STORAGE_KEY = "pick-trip-recent-views-owner";
const MAX_ITEMS = 10;

export interface RecentView {
  content: Content;
  viewedAt: number;
}

interface RecentViewsState {
  items: RecentView[];
  // 초기 렌더는 빈 배열이고, 마운트 시 localStorage에서 1회 로드한다.
  hydrated: boolean;
  hydrate: () => void;
  addView: (content: Content) => void;
  // 바구니와 같은 규칙. 비회원이 본 것은 이어받고, 다른 회원의 기록이면 비운다.
  claim: (uid: string) => void;
  // 로그아웃·탈퇴 때 기록과 주인을 지운다.
  release: () => void;
  // 바구니와 같다. 이 탭이 들고 있던 것을 버리고 저장소에 남은 것을 다시 읽는다.
  resync: () => void;
}

// 이 페이지에서 로그인이 확인된 회원. 볼 때 주인을 남기는 데 쓴다.
let memberUid: string | null = null;

// 빈 기록에는 주인이 없다. 남겨 두면 다음 사람이 비회원으로 본 것까지 지워진다.
function recordOwner(isEmpty: boolean) {
  if (isEmpty) localStorage.removeItem(OWNER_STORAGE_KEY);
  else if (memberUid) localStorage.setItem(OWNER_STORAGE_KEY, memberUid);
}

function readItems(): RecentView[] {
  try {
    const parsed: unknown = JSON.parse(
      localStorage.getItem(STORAGE_KEY) ?? "[]",
    );
    if (!Array.isArray(parsed)) return [];
    return (parsed as (Partial<RecentView> | null)[]).filter(
      (v): v is RecentView => typeof v?.content?.id === "string",
    );
  } catch {
    // 손상된 데이터는 무시
    return [];
  }
}

export const useRecentViewsStore = create<RecentViewsState>((set, get) => {
  function clear() {
    set({ items: [] });
    try {
      localStorage.removeItem(STORAGE_KEY);
      recordOwner(true);
    } catch {
      // 저장소를 쓸 수 없는 환경이면 남아 있는 기록도 없다.
    }
  }

  return {
    items: [],
    hydrated: false,

    hydrate: () => {
      if (get().hydrated) return;
      set({ items: readItems(), hydrated: true });
    },

    addView: (content) => {
      const prev = get().items.filter((v) => v.content.id !== content.id);
      const next = [{ content, viewedAt: Date.now() }, ...prev].slice(
        0,
        MAX_ITEMS,
      );
      set({ items: next });
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        recordOwner(false);
      } catch {
        // 저장하지 못해도 이번 방문 동안에는 보여준다.
      }
    },

    claim: (uid) => {
      memberUid = uid;
      try {
        const owner = localStorage.getItem(OWNER_STORAGE_KEY);
        if (owner && owner !== uid) clear();
        recordOwner(readItems().length === 0);
      } catch {
        // 저장소 오류가 로그인을 막지 않게 한다.
      }
    },

    release: () => {
      memberUid = null;
      clear();
    },

    resync: () => {
      memberUid = null;
      set({ items: readItems(), hydrated: true });
    },
  };
});
