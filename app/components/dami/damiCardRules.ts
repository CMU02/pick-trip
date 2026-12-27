import { REGIONS } from '../../constants/regions';
import type { DamiChange, DamiChatMessage, DamiLocalAction } from '../../hooks/useDamiChat';
import type { Content } from '../../types/content';
import type { DamiMissing, DamiMood, DamiStepName } from '../../types/dami';
import { isChangeRow, undoneText } from '../../utils/damiChanges';

export interface CardContext {
  selectedIds: string[];
  // 지금 여행 지역(selectedRegions[0]). 담이 action 적용(planDamiActions)과 같은 기준이다.
  regionId: string | null;
  hasBasketItems: boolean;
  // 다시 연 대화에서 지금은 없는 것으로 확인된 장소
  goneIds?: readonly string[];
}

// 상세를 열어도 볼 것이 없는 장소에는 추천한 이유 대신 이 말을 적는다.
export const GONE_TEXT = '지금은 없는 장소예요';

// showAdd: 지원 지역 장소만 담을 수 있다 — 모르는 지역으로 setTripRegion하면 바구니만 비워진다.
// needsRegionConfirm: 다른 지역 장소를 담으면 지역이 바뀌며 바구니가 비워지므로 먼저 묻는다.
export function cardActionState(card: Pick<Content, 'id' | 'regionId'>, ctx: CardContext) {
  const added = ctx.selectedIds.includes(card.id);
  const gone = ctx.goneIds?.includes(card.id) ?? false;
  return {
    showAdd: REGIONS.some((r) => r.id === card.regionId) && !gone,
    added,
    gone,
    needsRegionConfirm: !added && card.regionId !== ctx.regionId && ctx.hasBasketItems,
  };
}

// 카드의 담기 자리에 둘 것. 휴무 단계에서 담기만 하면 쉬는 곳이 남으므로 바꾸기만 둔다.
export function cardAddMode(
  step: DamiStepName | null,
  { showAdd, added }: { showAdd: boolean; added: boolean },
): 'add' | 'swap' | 'none' {
  if (!showAdd) return 'none';
  if (step !== 'CLOSED') return 'add';
  return added ? 'none' : 'swap';
}

// 일정을 만들 수 있는지는 답의 readyToPlan이 아니라 지금 상태로 본다 — 답 이후 카드를 담거나
// 빼서 바구니가 바뀌었을 수 있다. 날짜·2곳 이상은 바구니 탭 CTA와 같은 조건이다. 담이가 묻는 순서로 준다.
export function missingForPlan(s: {
  hasRegion: boolean;
  hasTripDate: boolean;
  basketCount: number;
}): DamiMissing[] {
  const missing: DamiMissing[] = [];
  if (!s.hasRegion) missing.push('REGION');
  if (s.basketCount < 2) missing.push('PLACES');
  if (!s.hasTripDate) missing.push('TRIP_DATE');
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
  if (!isLatest || change.undo === 'expired') return 'none';
  if (change.undo === 'available') return pending ? 'button-disabled' : 'button';
  return change.undo;
}

// 담이 말풍선의 말. 되돌린 답은 "바꿨어요"라는 말이 더는 맞지 않아 돌려놓았다고 바꿔 말한다.
export function replyHeadline(message: Extract<DamiChatMessage, { role: 'dami' }>): {
  text: string;
  mood: DamiMood;
} {
  const { reply, change } = message;
  return change?.undo === 'undone' && change.rows.some(isChangeRow)
    ? { text: undoneText(change), mood: 'neutral' }
    : { text: reply.text, mood: reply.mood };
}

// 서버가 담이 요청·일정 생성에서 받는 바구니 상한(DamiTrip.basket)
export const BASKET_LIMIT = 30;

export interface AddPlan {
  toAdd: Content[];
  // 다른 지역이면 바꿀 지역 id. 바꾸면 바구니가 비워진다.
  changeRegion: string | null;
  // 새로 담아야 하는 곳 수. toAdd보다 많으면 상한에 걸린 것이다.
  wanted: number;
}

// 여러 곳을 한 번에 담을 때 무엇을 담을지. 첫 장소의 지역 한 곳만 담는다.
export function planAdd(contents: Content[], ctx: CardContext): AddPlan {
  const addable = contents.filter((content) => cardActionState(content, ctx).showAdd);
  const regionId = addable[0]?.regionId ?? null;
  const sameRegion = addable.filter((content) => content.regionId === regionId);
  // 지역을 바꾸면 바구니가 비워지므로 이미 담긴(✓) 카드도 다시 담는다.
  const changeRegion = regionId !== ctx.regionId ? regionId : null;
  const fresh = changeRegion
    ? sameRegion
    : sameRegion.filter((content) => !ctx.selectedIds.includes(content.id));
  const room = Math.max(0, BASKET_LIMIT - (changeRegion ? 0 : ctx.selectedIds.length));
  return { toAdd: fresh.slice(0, room), changeRegion, wanted: fresh.length };
}

export function addNotice(added: number, wanted: number): string {
  if (wanted === 0) return '이미 모두 담았어요';
  if (added === 0) return '바구니가 가득 차서 담지 못했어요';
  return added < wanted
    ? `바구니가 가득 차서 ${added}곳만 담았어요`
    : `${added}곳을 바구니에 담았어요`;
}

// "모두 담기"로 담을 수 있고 아직 안 담은 카드 수. 지역이 섞인 묶음은 담지 않으므로 0이다.
export function addableCount(
  places: { content: Pick<Content, 'id' | 'regionId'> }[],
  ctx: CardContext,
): number {
  if (isMixedRegionGroup(places)) return 0;
  return places.filter(({ content }) => {
    const { showAdd, added } = cardActionState(content, ctx);
    return showAdd && !added;
  }).length;
}

// 앱이 한 말에 붙는 버튼. onMap은 지도 위 대화, quickActions는 거기서 지금 누를 수 있는 말풍선이다.
// blocked: 답을 기다리는 동안 막는 버튼
export function localButton(
  action: DamiLocalAction,
  view: { canRetry: boolean; quickActions: boolean; onMap: boolean; ctx: CardContext },
): { label: string; primary: boolean; blocked: boolean } | null {
  switch (action.kind) {
    case 'retry':
      return view.canRetry ? { label: '다시 보내기', primary: true, blocked: true } : null;
    case 'explore':
      return {
        label: view.onMap ? '직접 찾아보기' : '직접 담기(탐색)',
        primary: false,
        blocked: false,
      };
    case 'login':
      return { label: '로그인하기', primary: true, blocked: false };
  }
  if (!view.quickActions) return null;
  switch (action.kind) {
    case 'basket':
      return { label: '바구니에서 보기', primary: false, blocked: false };
    case 'say':
      return { label: action.label, primary: false, blocked: true };
    case 'pickDate':
      return { label: '날짜 정하기', primary: true, blocked: true };
    case 'addPlaces': {
      const count = addableCount(
        action.contents.map((content) => ({ content })),
        view.ctx,
      );
      return count ? { label: `추천한 ${count}곳 담기`, primary: false, blocked: true } : null;
    }
  }
}
