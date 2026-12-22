"use client";

import { useSavedItinerariesStore } from "@/stores/savedItinerariesStore";

// 전역 저장 일정 스토어를 구독하는 얇은 훅. 여러 컴포넌트 인스턴스가 상태를 공유한다.
export function useSavedItineraries() {
  const items = useSavedItinerariesStore((s) => s.items);
  const add = useSavedItinerariesStore((s) => s.add);
  const remove = useSavedItinerariesStore((s) => s.remove);

  return { items, add, remove };
}
