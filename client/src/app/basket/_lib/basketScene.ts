import type { BasketItem } from "@/types/basket";
import type { LatLng } from "@/types/map";
import type { MapScene, ScenePin } from "@/types/mapScene";

/** 담은 순서의 번호 핀. 좌표를 모르는 곳은 핀만 없고 번호는 차지한다. */
export function buildBasketScene(
  items: BasketItem[],
  coords: Map<string, LatLng>,
  isLocating: boolean,
): MapScene {
  const pins = items.flatMap(({ content }, index): ScenePin[] => {
    const coord = coords.get(content.id);
    if (!coord) return [];
    const number = index + 1;
    return [
      {
        ...coord,
        content,
        number,
        isInBasket: true,
        status: `바구니 ${number}번째`,
      },
    ];
  });
  return {
    owner: "basket",
    pins,
    // 덜 온 채로 맞추면 다 온 뒤에 지도가 한 번 더 움직인다. 좌표를 받지 못했다가 다시
    // 물어 받은 곳까지 보이도록 key에는 핀이 있는 곳만 넣는다.
    fit: isLocating
      ? null
      : {
          key: pins.map(({ content }) => content.id).join(","),
          points: pins.map(({ lat, lng }) => ({ lat, lng })),
        },
  };
}
