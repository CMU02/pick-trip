"use client";

import { useEffect } from "react";

import { useSavedItineraries } from "@/hooks/useSavedItineraries";
import { useItineraryMapSnapshotStore } from "@/stores/itineraryMapSnapshotStore";
import {
  readAllSavedItineraryIds,
  useSavedItinerariesStore,
} from "@/stores/savedItinerariesStore";

// 저장한 일정 지도 스냅샷 스토어를 구독하는 얇은 훅. 마운트 시 hydrate 하고,
// 어느 회원의 저장 목록에도 없는 orphan 스냅샷을 정리한다.
export function useItineraryMapSnapshots() {
  const hydrate = useItineraryMapSnapshotStore((s) => s.hydrate);
  const pruneTo = useItineraryMapSnapshotStore((s) => s.pruneTo);
  const snapshots = useItineraryMapSnapshotStore((s) => s.snapshots);
  const setSnapshot = useItineraryMapSnapshotStore((s) => s.set);
  const removeSnapshot = useItineraryMapSnapshotStore((s) => s.remove);
  const { items } = useSavedItineraries();
  const isListKnown = useSavedItinerariesStore((s) => s.hydrated);

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  useEffect(() => {
    // 목록을 모를 때(세션 확인 중, 로그아웃) 정리하면 스냅샷이 모두 지워진다.
    if (!isListKnown) return;
    pruneTo([
      ...items.map((i) => i.itineraryId),
      ...readAllSavedItineraryIds(),
    ]);
  }, [items, isListKnown, pruneTo]);

  return { snapshots, setSnapshot, removeSnapshot };
}
