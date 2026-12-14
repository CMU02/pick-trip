import { REGIONS } from '../../constants/regions';
import type { DamiChange } from '../../hooks/useDamiChat';
import type { Content } from '../../types/content';
import type { DamiMissing } from '../../types/dami';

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

// 일정을 만들 수 있는지는 답의 readyToPlan이 아니라 지금 상태로 본다 — 답 이후 카드를 담거나
// 빼서 바구니가 바뀌었을 수 있다. 날짜·2곳 이상은 바구니 탭 CTA와 같은 조건이다.
export function missingForPlan(s: {
  hasRegion: boolean;
  hasTripDate: boolean;
  basketCount: number;
}): DamiMissing[] {
  const missing: DamiMissing[] = [];
  if (!s.hasRegion) missing.push('REGION');
  if (!s.hasTripDate) missing.push('TRIP_DATE');
  if (s.basketCount < 2) missing.push('PLACES');
  return missing;
}

// 지역을 좁히는 단계에서는 여러 지역 카드가 함께 온다. 이때 "모두 담기"는 숨긴다.
export const isMixedRegionGroup = (places: { content: Pick<Content, 'regionId'> }[]) =>
  new Set(places.map((p) => p.content.regionId)).size > 1;

// 변경 카드의 되돌리기 자리. 되돌린 카드는 대화가 이어져도 '되돌렸어요'를 유지하고,
// 나머지는 최신 카드(그 뒤로 사용자가 말하지 않은 것)에서만 보인다.
export function changeCardUndoArea(
  change: Pick<DamiChange, 'undo'>,
  { isLatest, pending }: { isLatest: boolean; pending: boolean },
): 'button' | 'button-disabled' | 'undone' | 'stayLimit' | 'changed' | 'failed' | 'none' {
  if (change.undo === 'undone') return 'undone';
  if (!isLatest) return 'none';
  if (change.undo === 'available') return pending ? 'button-disabled' : 'button';
  return change.undo;
}
