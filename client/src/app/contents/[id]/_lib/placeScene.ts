import { contentCoord } from "@/lib/geo";
import type { Content, ContentDetail } from "@/types/content";
import type { MapScene, ScenePin } from "@/types/mapScene";

/** 보고 있는 곳과 가까운 곳. 이곳의 좌표를 모르면 지도에 놓을 것이 없다. */
export function buildPlaceScene(
  content: ContentDetail,
  nearby: Content[],
  basketIds: ReadonlySet<string>,
): MapScene | null {
  const toPins = (place: Content): ScenePin[] => {
    const coord = contentCoord(place);
    if (!coord) return [];
    return [
      {
        ...coord,
        content: place,
        number: null,
        isInBasket: basketIds.has(place.id),
        hasName: true,
      },
    ];
  };

  const [here] = toPins(content);
  if (!here) return null;
  const others = nearby.flatMap(toPins);
  const pins: ScenePin[] = [{ ...here, isCurrent: true }, ...others];
  return {
    owner: "place",
    pins,
    fit: {
      // 가까운 곳을 받으면 key가 달라져 모두 보이게 한 번 더 맞춘다.
      key: others.length > 0 ? `${content.id}:near` : content.id,
      points: pins.map(({ lat, lng }) => ({ lat, lng })),
    },
  };
}
