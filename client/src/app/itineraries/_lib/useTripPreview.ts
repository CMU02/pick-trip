"use client";

import { useEffect, useMemo, useState } from "react";

import { useItemPlaces } from "@/app/itinerary/_lib/useItemPlaces";
import { useItineraryDetail } from "@/hooks/useItineraries";
import { useTripMapData } from "@/hooks/useTripMapData";
import { markStayOnly, withTravel } from "@/lib/itineraryTravel";
import { useMapStageStore } from "@/stores/mapStageStore";
import type { Day, ItinerarySummary } from "@/types/itinerary";

import { buildTripScene } from "./tripScene";

const NO_DAYS: Day[] = [];

/**
 * 고른 일정을 지도에 놓고, 지금 지도에 있는 일정의 id를 준다. 새 일정의 상세와 좌표를
 * 받을 때까지는 앞 일정을 그대로 둔다. null이거나 상세를 받지 못하면 지도를 비운다.
 */
export function useTripPreview(trip: ItinerarySummary | null): string | null {
  const detail = useItineraryDetail(trip);
  const days = useMemo(
    () => markStayOnly(detail?.days ?? NO_DAYS),
    [detail?.days],
  );
  const mapData = useTripMapData(detail?.itineraryId ?? null, days, true);
  const places = useItemPlaces({
    dayId: "all",
    dayIndex: 0,
    items: days.flatMap((day) => day.items),
  });
  const isReady = Boolean(detail) && mapData.status !== "loading";

  const travelMode = detail?.travelMode ?? undefined;
  const tripId = detail === null ? null : (trip?.itineraryId ?? null);
  const [shownId, setShownId] = useState<string | null>(null);
  const isChanged = tripId === null || isReady;
  if (isChanged && shownId !== tripId) setShownId(tripId);

  useEffect(() => {
    const { setScene, clearScene } = useMapStageStore.getState();
    if (tripId === null) clearScene("saved");
    else if (trip && isReady) {
      const timedDays = days.map((day) =>
        withTravel(
          day,
          mapData.days.find((d) => d.dayIndex === day.dayIndex),
          travelMode,
        ),
      );
      setScene(
        buildTripScene({ summary: trip, days: timedDays, mapData, places }),
      );
    }
  }, [trip, tripId, isReady, days, mapData, places, travelMode]);

  // 장면이 바뀔 때마다 지우면 고른 핀이 풀리므로 떠날 때만 지운다.
  useEffect(() => () => useMapStageStore.getState().clearScene("saved"), []);

  return shownId;
}
