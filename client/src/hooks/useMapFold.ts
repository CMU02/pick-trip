import { useLayoutEffect, useSyncExternalStore } from "react";

import type { MapRoute } from "@/lib/mapRoutes";
import { BASKET_MAP_KEY, EXPLORE_MAP_KEY } from "@/lib/memberHint";

export type FoldRoute = Extract<MapRoute, "basket" | "explore" | "place">;
type MapFold = "folded" | "open";

// lib/memberHint의 PRE_PAINT_SCRIPT와 같은 기준이다. 768px 미만에서는 지도와 목록이
// 번갈아 화면을 다 쓴다.
const SPLIT_QUERY = "(min-width: 768px)";
const WIDE_QUERY = "(min-width: 1024px)";

const matches = (query: string) => window.matchMedia(query).matches;
const toFold = (value: string | null | undefined): MapFold | null =>
  value === "folded" || value === "open" ? value : null;

interface FoldOptions {
  // <html>에 다는 표시. data-basket-map처럼 읽힌다.
  mark: "basketMap" | "exploreMap" | "placeMap";
  // 768px 이상에서 고른 것을 기억하는 곳. 없으면 그 폭에서는 접을 수 없다.
  storageKey: string | null;
  // 고른 것이 없을 때 펼치는 폭.
  openQuery: string;
}

function createFold({ mark, storageKey, openQuery }: FoldOptions) {
  // 접힘은 <html>에만 둔다. 첫 그리기 전에 스크립트가 정한 값을 이어받고,
  // shell.module.css와 globals.css가 같은 값을 본다.
  const listeners = new Set<() => void>();

  // 휴대폰에서 지도를 열기 직전의 목록. 감추면 스크롤과 초점을 잃으므로 돌려줄 것을 남긴다.
  let leftList: { scrollY: number; focused: Element | null } | null = null;

  function apply(fold: MapFold) {
    document.documentElement.dataset[mark] = fold;
    for (const notify of listeners) notify();
  }

  function initialFold(): MapFold {
    if (!matches(SPLIT_QUERY)) return "folded";
    let saved: MapFold | null = null;
    try {
      saved = storageKey ? toFold(localStorage.getItem(storageKey)) : null;
    } catch {}
    return saved ?? (matches(openQuery) ? "open" : "folded");
  }

  // 넓은 화면에서 펼친 지도는 768px 미만으로 줄면 접힌 것이다. 폭이 바뀐 것을 먼저 들은
  // 다른 구독자가 옛 값으로 그리지 않게, 표시를 고치기 전이라도 접힌 것으로 본다.
  function read(): MapFold {
    if (!leftList && !matches(SPLIT_QUERY)) return "folded";
    return toFold(document.documentElement.dataset[mark]) ?? initialFold();
  }

  function subscribe(onChange: () => void) {
    const queries = [SPLIT_QUERY, WIDE_QUERY].map((q) => window.matchMedia(q));
    const handleWidthChange = () => {
      // 지도와 목록이 나란한 폭에서는 돌려줄 스크롤이 없다.
      if (matches(SPLIT_QUERY)) leftList = null;
      apply(initialFold());
    };
    listeners.add(onChange);
    for (const media of queries) {
      media.addEventListener("change", handleWidthChange);
    }
    // 다른 화면으로 들어왔으면 스크립트가 정해 두지 않았다.
    if (!document.documentElement.dataset[mark]) apply(initialFold());
    return () => {
      listeners.delete(onChange);
      for (const media of queries) {
        media.removeEventListener("change", handleWidthChange);
      }
    };
  }

  function toggle() {
    const isSplit = matches(SPLIT_QUERY);
    if (isSplit && !storageKey) return;
    const next = read() === "folded" ? "open" : "folded";
    if (!isSplit && next === "open") {
      leftList = {
        scrollY: window.scrollY,
        focused: document.activeElement,
      };
    }
    apply(next);
    if (!isSplit || !storageKey) return;
    try {
      localStorage.setItem(storageKey, next);
    } catch {
      // 저장소를 쓸 수 없으면 이 화면에서만 바뀐다.
    }
  }

  function resetNarrow() {
    if (matches(SPLIT_QUERY)) return;
    leftList = null;
    apply("folded");
  }

  function takeLeftList() {
    const left = leftList;
    leftList = null;
    return left;
  }

  return { read, subscribe, toggle, resetNarrow, takeLeftList };
}

const FOLDS: Record<FoldRoute, ReturnType<typeof createFold>> = {
  basket: createFold({
    mark: "basketMap",
    storageKey: BASKET_MAP_KEY,
    openQuery: WIDE_QUERY,
  }),
  explore: createFold({
    mark: "exploreMap",
    storageKey: EXPLORE_MAP_KEY,
    openQuery: SPLIT_QUERY,
  }),
  place: createFold({
    mark: "placeMap",
    storageKey: null,
    openQuery: SPLIT_QUERY,
  }),
};

export function isFoldRoute(route: MapRoute | null): route is FoldRoute {
  return route !== null && route in FOLDS;
}

/** 화면을 떠날 때 부른다. 휴대폰에서는 다음에 들어올 때 본문부터 보인다. */
export function resetNarrowMap(route: FoldRoute): void {
  FOLDS[route].resetNarrow();
}

/**
 * 그 화면의 지도를 접었는지. 서버와 하이드레이션에서는 알 수 없어 isReady가
 * false이고 접힌 것으로 본다. 여러 곳에서 써도 같은 값이다.
 */
export function useMapFold(route: FoldRoute): {
  isReady: boolean;
  isFolded: boolean;
  toggle(): void;
} {
  const { read, subscribe, toggle, takeLeftList } = FOLDS[route];
  const fold = useSyncExternalStore<MapFold | null>(
    subscribe,
    read,
    () => null,
  );
  const isFolded = fold !== "open";

  useLayoutEffect(() => {
    if (!isFolded) return;
    const left = takeLeftList();
    if (!left) return;
    window.scrollTo(0, left.scrollY);
    // 지도를 연 채 상세에 다녀왔으면 누른 버튼은 이미 사라졌고 새로 그린 것이 있다.
    const target = left.focused?.isConnected
      ? left.focused
      : document.querySelector('[data-slot="map-fab"]');
    if (target instanceof HTMLElement) target.focus({ preventScroll: true });
  }, [isFolded, takeLeftList]);

  return { isReady: fold !== null, isFolded, toggle };
}
