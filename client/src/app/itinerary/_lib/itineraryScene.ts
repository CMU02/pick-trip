import { contentCoord } from "@/lib/geo";
import { formatTimeRange } from "@/lib/itinerary";
import { roadPath } from "@/lib/mapFit";
import type { BasketItem } from "@/types/basket";
import type { Day } from "@/types/itinerary";
import type { ItineraryMapDay, LatLng } from "@/types/map";
import type { MapScene, SceneLine, ScenePin } from "@/types/mapScene";
import type { Region } from "@/types/region";
import type { ItemPlaces } from "./useItemPlaces";

interface DaySceneInput {
  owner?: "itinerary" | "trip";
  region: Region;
  day: Day;
  mapDay: ItineraryMapDay | undefined;
  places: ItemPlaces;
  // 좌표를 아직 찾는 중인지.
  isLoading: boolean;
}

// 순서와 무관하게 같은 장소들이면 같은 값이다.
const sameSet = (ids: string[]) =>
  [...ids].sort((a, b) => a.localeCompare(b)).join(",");

function linesOf(mapDay: ItineraryMapDay | undefined): SceneLine[] {
  if (!mapDay || mapDay.points.length < 2) return [];
  const { points, route } = mapDay;
  return [
    route
      ? { isRoad: true, path: roadPath(route) }
      : { isRoad: false, path: points.map(({ lat, lng }) => ({ lat, lng })) },
  ];
}

/** 핀과 함께 지도에 맞출 길. 직선은 핀 밖으로 나가지 않으므로 뺀다. */
export const fitPathOf = (lines: SceneLine[]): LatLng[] =>
  lines.flatMap(({ isRoad, path }) => (isRoad ? path : []));

/** 고른 날의 핀과 길. 번호는 목록과 같다. */
export function buildDayScene({
  owner = "itinerary",
  region,
  day,
  mapDay,
  places,
  isLoading,
}: DaySceneInput): MapScene {
  const pins = (mapDay?.points ?? []).flatMap(
    ({ lat, lng, number }, index): ScenePin[] => {
      const order = number ?? index + 1;
      const item = day.items[order - 1];
      if (!item) return [];
      const place = places[item.contentId];
      const reason = formatTimeRange(item.startTime, item.endTime);
      return [
        {
          lat,
          lng,
          number: order,
          key: item.itemId,
          status: `${day.dayIndex}일차 ${order}번째`,
          isInBasket: false,
          isViewOnly: true,
          ...(reason && { reason }),
          content: {
            id: item.contentId,
            name: item.title,
            region,
            category: place?.category,
            imageUrl: place?.imageUrl ?? null,
            address: "",
          },
        },
      ];
    },
  );

  const lines = isLoading ? [] : linesOf(mapDay);
  return {
    owner,
    pins,
    fit:
      isLoading || pins.length === 0
        ? null
        : {
            key: `${day.dayIndex}:${sameSet(day.items.map((i) => i.contentId))}`,
            points: pins,
            path: fitPathOf(lines),
          },
    lines,
  };
}

/** 만드는 동안 보일 담은 곳. */
export function buildWaitingScene(
  items: BasketItem[],
  coords: Map<string, LatLng | null>,
): MapScene {
  const pins = items.flatMap(({ content }, index): ScenePin[] => {
    const coord = contentCoord(content) ?? coords.get(content.id);
    if (!coord) return [];
    return [
      {
        ...coord,
        content,
        number: index + 1,
        status: `바구니 ${index + 1}번째`,
        isInBasket: true,
        isViewOnly: true,
      },
    ];
  });
  return {
    owner: "itinerary",
    pins,
    fit: {
      key: `waiting:${sameSet(pins.map((pin) => pin.content.id))}`,
      points: pins,
    },
  };
}
