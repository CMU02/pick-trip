import { useLayoutEffect, useSyncExternalStore } from "react";

import { BASKET_MAP_KEY } from "@/lib/memberHint";

type MapFold = "folded" | "open";

// lib/memberHint의 PRE_PAINT_SCRIPT와 같은 기준이다. 768px 미만에서는 지도와 목록이
// 번갈아 화면을 다 쓴다.
const SPLIT_QUERY = "(min-width: 768px)";
const WIDE_QUERY = "(min-width: 1024px)";

const matches = (query: string) => window.matchMedia(query).matches;
const toFold = (value: string | null | undefined): MapFold | null =>
  value === "folded" || value === "open" ? value : null;

// 접힘은 <html data-basket-map>에만 둔다. 첫 그리기 전에 스크립트가 정한 값을 이어받고,
// shell.module.css와 globals.css가 같은 값을 본다.
const listeners = new Set<() => void>();

// 휴대폰에서 지도를 열기 직전의 목록. 감추면 스크롤과 초점을 잃으므로 돌려줄 것을 남긴다.
let leftList: { scrollY: number; focused: Element | null } | null = null;

function apply(fold: MapFold) {
  document.documentElement.dataset.basketMap = fold;
  for (const notify of listeners) notify();
}

function initialFold(): MapFold {
  if (!matches(SPLIT_QUERY)) return "folded";
  let saved: MapFold | null = null;
  try {
    saved = toFold(localStorage.getItem(BASKET_MAP_KEY));
  } catch {}
  return saved ?? (matches(WIDE_QUERY) ? "open" : "folded");
}

// 넓은 화면에서 펼친 지도는 768px 미만으로 줄면 접힌 것이다. 폭이 바뀐 것을 먼저 들은
// 다른 구독자가 옛 값으로 그리지 않게, 표시를 고치기 전이라도 접힌 것으로 본다.
function readFold(): MapFold {
  if (!leftList && !matches(SPLIT_QUERY)) return "folded";
  return toFold(document.documentElement.dataset.basketMap) ?? initialFold();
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
  // 바구니가 아닌 화면으로 들어왔으면 스크립트가 정해 두지 않았다.
  if (!document.documentElement.dataset.basketMap) apply(initialFold());
  return () => {
    listeners.delete(onChange);
    for (const media of queries) {
      media.removeEventListener("change", handleWidthChange);
    }
  };
}

function toggle() {
  const next = readFold() === "folded" ? "open" : "folded";
  const isSplit = matches(SPLIT_QUERY);
  if (!isSplit && next === "open") {
    leftList = {
      scrollY: window.scrollY,
      focused: document.activeElement,
    };
  }
  apply(next);
  if (!isSplit) return;
  try {
    localStorage.setItem(BASKET_MAP_KEY, next);
  } catch {
    // 저장소를 쓸 수 없으면 이 화면에서만 바뀐다.
  }
}

/** 바구니를 떠날 때 부른다. 휴대폰에서는 다음에 들어올 때 목록부터 보인다. */
export function resetNarrowBasketMap(): void {
  if (matches(SPLIT_QUERY)) return;
  leftList = null;
  apply("folded");
}

/**
 * 바구니 화면의 지도를 접었는지. 서버와 하이드레이션에서는 알 수 없어 isReady가
 * false이고 접힌 것으로 본다. 여러 곳에서 써도 같은 값이다.
 */
export function useBasketMapFold(): {
  isReady: boolean;
  isFolded: boolean;
  toggle(): void;
} {
  const fold = useSyncExternalStore<MapFold | null>(
    subscribe,
    readFold,
    () => null,
  );
  const isFolded = fold !== "open";

  useLayoutEffect(() => {
    if (!isFolded || !leftList) return;
    const { scrollY, focused } = leftList;
    leftList = null;
    window.scrollTo(0, scrollY);
    if (focused instanceof HTMLElement) focused.focus({ preventScroll: true });
  }, [isFolded]);

  return { isReady: fold !== null, isFolded, toggle };
}
