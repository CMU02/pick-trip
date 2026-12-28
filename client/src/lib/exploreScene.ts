import { contentCoord } from "@/lib/geo";
import type { Content } from "@/types/content";
import type { MapScene, ScenePin } from "@/types/mapScene";

interface ExploreSceneInput {
  /** 조건에 맞는 곳. 목록에 아직 펼치지 않은 곳까지 모두 핀이 된다. */
  places: Content[];
  /** 종류로 거르기 전의 곳. 종류를 바꿔도 지도가 움직이지 않게 여기에 맞춘다. */
  found: Content[];
  /** found가 다 모였는지. 검색은 끝까지 받아야 안다. */
  isFoundKnown: boolean;
  basketIds: ReadonlySet<string>;
  region: string;
  ids: string[];
  keyword: string;
}

export function buildExploreScene({
  places,
  found,
  isFoundKnown,
  basketIds,
  region,
  ids,
  keyword,
}: ExploreSceneInput): MapScene {
  const pins = places.flatMap((content): ScenePin[] => {
    const coord = contentCoord(content);
    if (!coord) return [];
    const isInBasket = basketIds.has(content.id);
    const pin = { ...coord, content, number: null, isInBasket };
    return [
      content.everydayStore && !isInBasket ? { ...pin, isFaint: true } : pin,
    ];
  });
  return {
    owner: "explore",
    pins,
    fit: {
      key: [region, ids.join(), keyword].join("|"),
      points: isFoundKnown
        ? found.flatMap((content) => contentCoord(content) ?? [])
        : [],
    },
  };
}
