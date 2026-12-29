import { buildDayScene, fitPathOf } from "@/app/itinerary/_lib/itineraryScene";
import type { ItemPlaces } from "@/app/itinerary/_lib/useItemPlaces";
import type { Day, ItinerarySummary } from "@/types/itinerary";
import type { ItineraryMapData } from "@/types/map";
import type { MapScene } from "@/types/mapScene";

interface TripSceneInput {
  summary: ItinerarySummary;
  days: Day[];
  mapData: ItineraryMapData;
  places: ItemPlaces;
}

/** 일정 전체의 핀과 길. 번호는 첫날부터 이어지고, 길은 날마다 한 갈래다. */
export function buildTripScene({
  summary: { itineraryId, region },
  days,
  mapData,
  places,
}: TripSceneInput): MapScene {
  // 좌표를 모르는 곳도 번호는 차지하므로 핀이 아니라 장소를 센다.
  let placeCount = 0;
  const scenes = days.map((day) => {
    const before = placeCount;
    placeCount += day.items.length;
    const { pins, lines } = buildDayScene({
      region,
      day,
      mapDay: mapData.days.find((d) => d.dayIndex === day.dayIndex),
      places,
      isLoading: false,
    });
    return {
      lines: lines ?? [],
      pins: pins.map((pin) => {
        const number = before + (pin.number ?? 0);
        return { ...pin, number, status: `일정 ${number}번째` };
      }),
    };
  });

  const pins = scenes.flatMap((scene) => scene.pins);
  const lines = scenes.flatMap((scene) => scene.lines);
  const contentIds = days.flatMap((day) => day.items.map((i) => i.contentId));
  return {
    owner: "saved",
    pins,
    lines,
    fit:
      pins.length === 0
        ? null
        : {
            key: `${itineraryId}:${contentIds.join(",")}`,
            points: pins,
            path: fitPathOf(lines),
          },
  };
}
