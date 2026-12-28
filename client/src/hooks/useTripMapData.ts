"use client";

import { useEffect, useLayoutEffect } from "react";

import { useItineraryMapData } from "@/hooks/useItineraryMapData";
import {
  coversDays,
  fromSnapshot,
  toSnapshot,
} from "@/lib/itineraryMapSnapshot";
import { useItineraryMapSnapshotStore } from "@/stores/itineraryMapSnapshotStore";
import type { Day } from "@/types/itinerary";
import type { ItineraryMapData } from "@/types/map";

const NO_DAYS: Day[] = [];

/**
 * 저장한 일정의 지도 데이터. 남겨 둔 기록이 지금 순서와 맞으면 그것을 쓰고, 아니면
 * 새로 푼다. canKeep이면(고치는 중이 아니면) 다 푼 것을 기록으로 남긴다.
 */
export function useTripMapData(
  itineraryId: string | null,
  days: Day[],
  canKeep: boolean,
): ItineraryMapData {
  const isHydrated = useItineraryMapSnapshotStore((s) => s.hydrated);
  const hydrate = useItineraryMapSnapshotStore((s) => s.hydrate);
  const setSnapshot = useItineraryMapSnapshotStore((s) => s.set);
  const snapshot = useItineraryMapSnapshotStore((s) =>
    itineraryId === null ? undefined : s.snapshots[itineraryId],
  );

  useLayoutEffect(() => {
    hydrate();
  }, [hydrate]);

  // 기록에는 장소가 있는 날만 있다.
  const placed = days.filter((day) => day.items.length > 0);
  const stored = fromSnapshot(snapshot);
  const kept = stored && coversDays(stored.days, placed) ? stored : null;

  const live = useItineraryMapData(isHydrated && !kept ? days : NO_DAYS, {
    isSettled: canKeep,
  });
  const liveDays = live.days;
  const isComplete =
    isHydrated &&
    !kept &&
    placed.length > 0 &&
    coversDays(
      liveDays.filter((mapDay) =>
        placed.some((day) => day.dayIndex === mapDay.dayIndex),
      ),
      placed,
    );

  useEffect(() => {
    if (itineraryId === null || !canKeep || !isComplete) return;
    setSnapshot(itineraryId, toSnapshot({ status: "ready", days: liveDays }));
  }, [itineraryId, canKeep, isComplete, liveDays, setSnapshot]);

  if (!isHydrated) return { ...live, status: "loading" };
  return kept ?? live;
}
