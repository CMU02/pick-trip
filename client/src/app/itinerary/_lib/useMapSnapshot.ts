import { useLayoutEffect, useRef } from "react";

import {
  coversDays,
  fromSnapshot,
  toSnapshot,
} from "@/lib/itineraryMapSnapshot";
import { useItineraryMapSnapshotStore } from "@/stores/itineraryMapSnapshotStore";
import type { ItineraryResponse } from "@/types/itinerary";
import type { ItineraryMapData } from "@/types/map";

// 저장에 성공한 일정에 지도 스냅샷을 맞춘다. 지도 데이터가 덜 해석됐으면, 남아
// 있는 스냅샷이 저장된 순서와 맞을 때만 두고 아니면 지워 새로 조회하게 한다.
function keepSnapshot(saved: ItineraryResponse, mapData: ItineraryMapData) {
  const store = useItineraryMapSnapshotStore.getState();
  // 화면에는 빈 날도 있지만 서버는 장소가 있는 날만 돌려준다.
  const days = mapData.days.filter(({ dayIndex }) =>
    saved.days.some((day) => day.dayIndex === dayIndex),
  );
  if (coversDays(days, saved.days)) {
    store.set(saved.itineraryId, toSnapshot({ ...mapData, days }));
    return;
  }
  store.hydrate();
  const existing = fromSnapshot(
    useItineraryMapSnapshotStore.getState().snapshots[saved.itineraryId],
  );
  if (existing && coversDays(existing.days, saved.days)) return;
  store.remove(saved.itineraryId);
}

/** 저장 요청을 보낸 뒤에 길을 다 찾을 수도 있어, 끝난 시점의 지도 데이터로 남긴다. */
export function useMapSnapshot(mapData: ItineraryMapData) {
  const latestRef = useRef(mapData);
  useLayoutEffect(() => {
    latestRef.current = mapData;
  }, [mapData]);
  return (saved: ItineraryResponse) => keepSnapshot(saved, latestRef.current);
}
