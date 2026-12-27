import { create } from "zustand";

import type { BasketItem, BasketPriority } from "@/types/basket";
import type { Content } from "@/types/content";

const STORAGE_KEY = "pick-trip-basket";
// 지금 바구니에 담긴 것의 주인인 회원 uid. 비회원만 담았거나 비어 있으면 없다.
const OWNER_STORAGE_KEY = "pick-trip-basket-owner";

interface BasketState {
  items: BasketItem[];
  // 초기 렌더는 빈 배열이고, 마운트 시 localStorage에서 1회 로드한다.
  hydrated: boolean;
  hydrate: () => void;
  add: (content: Content) => void;
  remove: (contentId: string) => void;
  setPriority: (contentId: string, priority: BasketPriority | null) => void;
  setStayMinutes: (contentId: string, minutes: number | null) => void;
  isInBasket: (contentId: string) => boolean;
  clear: () => void;
  // 로그인한 회원의 바구니로 삼는다. 비회원이 담은 것은 그대로 이어받고,
  // 다른 회원이 쓰던 바구니면 비워 앞사람이 담은 곳이 보이지 않게 한다.
  claim: (uid: string) => void;
  // 로그아웃·탈퇴 때 바구니를 비우고 주인 기록도 지운다.
  release: () => void;
  // 다른 탭에서 로그인 상태가 바뀌었을 때, 이 탭이 들고 있던 것을 버리고 저장소에
  // 남은 것을 다시 읽는다.
  resync: () => void;
  // 외부에서 계산한 다음 배열로 통째로 교체한다.
  save: (next: BasketItem[]) => void;
}

// 이 페이지에서 로그인이 확인된 회원. 담을 때 주인을 남기는 데 쓴다.
let memberUid: string | null = null;

// 빈 바구니에는 주인이 없다. 남겨 두면 다음 사람이 비회원으로 새로 담은 것을
// 로그인할 때 앞사람 것으로 잘못 알고 비우게 된다.
function recordOwner(isEmpty: boolean) {
  if (isEmpty) localStorage.removeItem(OWNER_STORAGE_KEY);
  else if (memberUid) localStorage.setItem(OWNER_STORAGE_KEY, memberUid);
}

// raw 배열 JSON 형태 그대로 저장한다(persist 래퍼를 쓰지 않는다).
function persist(items: BasketItem[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  recordOwner(items.length === 0);
}

export const useBasketStore = create<BasketState>((set, get) => ({
  items: [],
  hydrated: false,

  hydrate: () => {
    if (get().hydrated) return;
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        const parsed: BasketItem[] = JSON.parse(stored);
        // priority/desiredStayMinutes가 없는 손상/구버전 데이터는 null로 보정한다.
        set({
          items: parsed.map((i) => ({
            ...i,
            priority: i.priority ?? null,
            desiredStayMinutes: i.desiredStayMinutes ?? null,
          })),
        });
      }
    } catch {
      // 손상된 데이터는 무시
    }
    set({ hydrated: true });
  },

  add: (content) => {
    const prev = get().items;
    if (prev.some((i) => i.content.id === content.id)) return;
    const next = [
      ...prev,
      {
        content,
        addedAt: Date.now(),
        priority: null,
        desiredStayMinutes: null,
      },
    ];
    persist(next);
    set({ items: next });
  },

  setPriority: (contentId, priority) => {
    const next = get().items.map((i) =>
      i.content.id === contentId ? { ...i, priority } : i,
    );
    persist(next);
    set({ items: next });
  },

  setStayMinutes: (contentId, minutes) => {
    const next = get().items.map((i) =>
      i.content.id === contentId ? { ...i, desiredStayMinutes: minutes } : i,
    );
    persist(next);
    set({ items: next });
  },

  remove: (contentId) => {
    const next = get().items.filter((i) => i.content.id !== contentId);
    persist(next);
    set({ items: next });
  },

  isInBasket: (contentId) =>
    get().items.some((i) => i.content.id === contentId),

  clear: () => {
    localStorage.removeItem(STORAGE_KEY);
    recordOwner(true);
    set({ items: [] });
  },

  claim: (uid) => {
    memberUid = uid;
    try {
      const owner = localStorage.getItem(OWNER_STORAGE_KEY);
      if (owner && owner !== uid) get().clear();
      const stored = localStorage.getItem(STORAGE_KEY);
      recordOwner(!stored || stored === "[]");
    } catch {
      // 저장소를 쓸 수 없는 환경이면 남아 있는 바구니도 없다. 로그인은 막지 않는다.
    }
  },

  release: () => {
    memberUid = null;
    get().clear();
  },

  resync: () => {
    memberUid = null;
    set({ items: [], hydrated: false });
    get().hydrate();
  },

  save: (next) => {
    persist(next);
    set({ items: next });
  },
}));

// 다른 탭에서 바꾼 바구니는 이 탭의 스토어에 알려지지 않는다. 옛 값으로 덮지 않게
// 고치기 전에 저장된 값과 맞춘다.
export function latestBasketItems(): BasketItem[] {
  const { hydrated, hydrate, items } = useBasketStore.getState();
  if (!hydrated) {
    hydrate();
    return useBasketStore.getState().items;
  }
  try {
    const stored = localStorage.getItem(STORAGE_KEY) ?? "[]";
    if (stored !== JSON.stringify(items)) {
      useBasketStore.setState({ items: [], hydrated: false });
      hydrate();
    }
  } catch {
    // 저장소를 읽을 수 없으면 이 탭의 값이 유일한 값이다.
  }
  return useBasketStore.getState().items;
}
