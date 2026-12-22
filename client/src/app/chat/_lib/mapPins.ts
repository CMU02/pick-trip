import { toLatLng } from "@/lib/geo";
import type { BasketItem } from "@/types/basket";
import type { Content } from "@/types/content";
import type { DamiPlace } from "@/types/dami";
import type { LatLng } from "@/types/map";

export interface MapPin {
  contentId: string;
  name: string;
  label: string;
  inBasket: boolean;
  lat: number;
  lng: number;
}

// 담이가 알려 준 장소를 담은 바구니 항목은 좌표를 들고 있어 다시 조회하지 않아도 된다.
export function ownCoord(content: Content): LatLng | null {
  if (!("latitude" in content) || !("longitude" in content)) return null;
  const { latitude, longitude } = content;
  if (typeof latitude !== "number" || typeof longitude !== "number") {
    return null;
  }
  return toLatLng(latitude, longitude);
}

export function buildMapPins(input: {
  numbered: DamiPlace[];
  basket: BasketItem[];
  coords: Map<string, LatLng | null>;
}): MapPin[] {
  const { numbered, basket, coords } = input;
  const basketIds = new Set(basket.map((item) => item.content.id));
  const numberedIds = new Set(numbered.map((place) => place.content.id));
  const contents = [
    ...numbered.map((place) => place.content),
    ...basket
      .map((item) => item.content)
      .filter((content) => !numberedIds.has(content.id)),
  ];

  // 좌표가 없어 빠지는 곳도 번호는 차지한다. 카드 번호와 어긋나거나 좌표가 도착할 때 번호가 밀리지 않게.
  return contents.flatMap((content, index) => {
    const coord = ownCoord(content) ?? coords.get(content.id);
    if (!coord) return [];
    return [
      {
        contentId: content.id,
        name: content.name,
        label: String(index + 1),
        inBasket: basketIds.has(content.id),
        lat: coord.lat,
        lng: coord.lng,
      },
    ];
  });
}
