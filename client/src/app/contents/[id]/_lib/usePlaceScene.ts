import { useEffect } from "react";

import { useBasketStore } from "@/stores/basketStore";
import { useMapStageStore } from "@/stores/mapStageStore";
import type { ContentDetail } from "@/types/content";

import { buildPlaceScene } from "./placeScene";
import { useNearbyContents } from "./useNearbyContents";

/** 이어지는 지도에 이 장소와 가까운 곳을 놓는다. */
export function usePlaceScene(content: ContentDetail): void {
  const { contents } = useNearbyContents(content);
  const items = useBasketStore((s) => s.items);

  useEffect(() => {
    const basketIds = new Set(items.map((item) => item.content.id));
    const scene = buildPlaceScene(content, contents, basketIds);
    if (scene) useMapStageStore.getState().setScene(scene);
  }, [content, contents, items]);

  // 장면이 바뀔 때마다 지우면 고른 핀이 풀리므로 떠날 때만 지운다.
  useEffect(() => () => useMapStageStore.getState().clearScene("place"), []);
}
