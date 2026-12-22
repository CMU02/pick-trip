import { useSyncExternalStore } from "react";

import { SIDEBAR_KEY } from "@/lib/memberHint";

// lib/memberHint의 PRE_PAINT_SCRIPT와 같은 기준이다.
const WIDE_QUERY = "(min-width: 1280px)";

// 접힘은 <html data-sidebar>에만 둔다. 첫 그리기 전에 스크립트가 정한 값을 React가
// 그대로 이어받아, 새로 고칠 때 폭이 튀거나 전환 효과가 돌지 않는다.
const listeners = new Set<() => void>();

function apply(isCollapsed: boolean) {
  const { dataset } = document.documentElement;
  if (isCollapsed) dataset.sidebar = "collapsed";
  else delete dataset.sidebar;
  for (const notify of listeners) notify();
}

function isRememberedCollapsed() {
  try {
    return localStorage.getItem(SIDEBAR_KEY) === "collapsed";
  } catch {
    return false;
  }
}

// 좁은 화면에서 펼친 것은 본문을 좁히므로 이번만 쓰고 기억하지 않는다.
export function setSidebarCollapsed(isCollapsed: boolean) {
  apply(isCollapsed);
  if (!window.matchMedia(WIDE_QUERY).matches) return;
  try {
    if (isCollapsed) localStorage.setItem(SIDEBAR_KEY, "collapsed");
    else localStorage.removeItem(SIDEBAR_KEY);
  } catch {
    // 저장소를 쓸 수 없으면 이 화면에서만 바뀐다.
  }
}

function subscribe(onChange: () => void) {
  const media = window.matchMedia(WIDE_QUERY);
  const handleWidthChange = () =>
    apply(!media.matches || isRememberedCollapsed());
  listeners.add(onChange);
  media.addEventListener("change", handleWidthChange);
  return () => {
    listeners.delete(onChange);
    media.removeEventListener("change", handleWidthChange);
  };
}

export function useSidebarCollapsed(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => document.documentElement.dataset.sidebar === "collapsed",
    () => false,
  );
}
