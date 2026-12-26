import { contentCoord } from "@/lib/geo";
import type { BasketItem } from "@/types/basket";
import type { Content } from "@/types/content";
import type { DamiMapView, DamiPlace } from "@/types/dami";
import type { LatLng } from "@/types/map";
import type { ScenePin } from "@/types/mapScene";

// 지도에 그릴 핀. 번호는 카드에 있는 추천에만 붙이고, 담은 곳과 지역의 다른 장소는
// 번호 없는 작은 핀으로 둔다.
export function buildScenePins(input: {
  numbered: DamiPlace[];
  basket: BasketItem[];
  places: Content[];
  // 좌표 없이 담긴 곳을 따로 조회한 값
  coords: Map<string, LatLng | null>;
}): ScenePin[] {
  const { numbered, basket, places, coords } = input;
  const basketIds = new Set(basket.map((item) => item.content.id));
  const numberedIds = new Set(numbered.map((place) => place.content.id));
  const placeById = new Map(places.map((content) => [content.id, content]));
  const rest = new Map(
    [...basket.map((item) => item.content), ...places]
      .filter(({ id }) => !numberedIds.has(id))
      .map((content) => [content.id, content]),
  );

  const toPin = (
    content: Content,
    number: number | null,
    reason = "",
  ): ScenePin[] => {
    const known = placeById.get(content.id);
    const coord =
      contentCoord(content) ??
      (known && contentCoord(known)) ??
      coords.get(content.id);
    if (!coord) return [];
    return [
      {
        content,
        number,
        isInBasket: basketIds.has(content.id),
        ...coord,
        ...(reason && { reason }),
      },
    ];
  };

  return [
    // 좌표가 없어 빠지는 곳도 번호는 차지한다. 카드 번호와 어긋나지 않게.
    ...numbered.flatMap(({ content, reason }, i) =>
      toPin(content, i + 1, reason),
    ),
    ...[...rest.values()].flatMap((content) => toPin(content, null)),
  ];
}

export function countInView(points: LatLng[], view: DamiMapView): number {
  return points.filter(
    ({ lat, lng }) =>
      lat >= view.south &&
      lat <= view.north &&
      lng >= view.west &&
      lng <= view.east,
  ).length;
}
