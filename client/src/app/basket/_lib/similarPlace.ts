import { create } from "zustand";

import { swapPlace } from "@/lib/basketEdit";
import { getRecommendations } from "@/services/recommendationService";
import { latestBasketItems, useBasketStore } from "@/stores/basketStore";
import type { BasketItem } from "@/types/basket";
import type { Content } from "@/types/content";
import type { DamiTrip } from "@/types/dami";
import type { Region } from "@/types/region";

// 이번 여행에서 뺀 곳. 다시 추천받지 않는다. 최근에 뺀 곳이 앞이고, 상세를 보고 와도
// 남도록 화면 밖에 둔다.
let removed: { region: Region | null; ids: string[] } = {
  region: null,
  ids: [],
};

useBasketStore.subscribe(({ hydrated, items }) => {
  if (!hydrated) return;
  // 다른 지역을 담으면 비는 때 없이 한 번에 바뀐다.
  if (items.every(({ content }) => content.region !== removed.region)) {
    removed = { region: null, ids: [] };
  }
});

/** 비슷한 곳을 찾고 있는 장소. 상세를 보고 와도 이어지게 화면 밖에 둔다. */
export const useSimilarSearch = create<{ placeId: string | null }>(() => ({
  placeId: null,
}));

export function rememberRemoved({ id, region }: Content): void {
  const before = removed.region === region ? removed.ids : [];
  removed = { region, ids: [id, ...before.filter((other) => other !== id)] };
}

export type SwapResult =
  | { status: "replaced"; old: BasketItem; next: Content }
  | { status: "none" }
  | { status: "error" }
  // 찾는 사이 그 장소가 바구니에서 빠져 쓸 데가 없다.
  | { status: "dropped" };

/**
 * 같은 지역·분류에서 한 곳을 추천받아 그 자리에 바꿔 담는다. onSwap은 바꾸기 직전, 옛
 * 줄이 아직 화면에 있을 때 부른다.
 */
export async function swapForSimilar(
  place: Content,
  trip: DamiTrip,
  onSwap?: () => void,
): Promise<SwapResult> {
  // 다시 그리기 전에 두 번 눌렀다.
  if (useSimilarSearch.getState().placeId !== null) {
    return { status: "dropped" };
  }
  useSimilarSearch.setState({ placeId: place.id });
  const basketIds = latestBasketItems().map((item) => item.content.id);
  const removedIds = removed.region === place.region ? removed.ids : [];
  try {
    const [next] = await getRecommendations({
      region: place.region,
      nights: trip.tripDate?.nights ?? 0,
      travelDate: trip.tripDate?.startDate ?? null,
      conditions: [...(trip.companion ? [trip.companion] : []), ...trip.styles],
      category: place.category,
      size: 1,
      excludeContentIds: [...new Set([...basketIds, ...removedIds])],
    });
    if (!next || next.region !== place.region) return { status: "none" };

    const items = latestBasketItems();
    const old = items.find((item) => item.content.id === place.id);
    if (!old) return { status: "dropped" };
    const swapped = swapPlace(items, place.id, next);
    // 찾는 사이 추천받은 곳을 먼저 담았다.
    if (swapped === items) return { status: "none" };
    onSwap?.();
    useBasketStore.getState().save(swapped);
    rememberRemoved(place);
    return { status: "replaced", old, next };
  } catch (error) {
    console.warn("[basket] 비슷한 곳 찾기 실패", error);
    return { status: "error" };
  } finally {
    useSimilarSearch.setState({ placeId: null });
  }
}
