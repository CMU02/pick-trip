import { REGIONS } from '../../constants/regions';
import type { Content } from '../../types/content';

export interface CardContext {
  selectedIds: string[];
  // 지금 여행 지역(selectedRegions[0]). 담이 action 적용(planDamiActions)과 같은 기준이다.
  regionId: string | null;
  hasBasketItems: boolean;
}

// showAdd: 지원 지역 장소만 담을 수 있다 — 모르는 지역으로 setTripRegion하면 바구니만 비워진다.
// needsRegionConfirm: 다른 지역 장소를 담으면 지역이 바뀌며 바구니가 비워지므로 먼저 묻는다.
export function cardActionState(card: Pick<Content, 'id' | 'regionId'>, ctx: CardContext) {
  const added = ctx.selectedIds.includes(card.id);
  return {
    showAdd: REGIONS.some((r) => r.id === card.regionId),
    added,
    needsRegionConfirm: !added && card.regionId !== ctx.regionId && ctx.hasBasketItems,
  };
}

// 지역을 좁히는 단계에서는 여러 지역 카드가 함께 온다. 이때 "모두 담기"는 숨긴다.
export const isMixedRegionGroup = (places: { content: Pick<Content, 'regionId'> }[]) =>
  new Set(places.map((p) => p.content.regionId)).size > 1;
