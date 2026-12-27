import { useRef } from 'react';
import {
  type AddPlan,
  addNotice,
  type CardContext,
  cardActionState,
  missingForPlan,
  planAdd,
} from '../components/dami/damiCardRules';
import { REGIONS } from '../constants/regions';
import { useAppState } from '../contexts/AppStateContext';
import type { Content } from '../types/content';
import type { DamiMissing } from '../types/dami';
import { withEulReul } from '../utils/josa';
import { visibleTrip } from '../utils/tripDecided';
import { confirmRegionChange, type useDamiChat } from './useDamiChat';

const ADD_FAILED = '바구니에 담지 못했어요. 다시 시도해 주세요';
const ADD_AFTER_REPLY = '담이가 답한 뒤에 지역을 바꿔 담을 수 있어요';

const regionName = (id: string | null) => REGIONS.find((region) => region.id === id)?.name ?? null;

export interface DamiPlaceActions {
  ctx: CardContext;
  // 담는 중에 또 누른 탭은 무시한다.
  toggleCard: (content: Content) => void;
  addAll: (contents: Content[]) => void;
  // 지금 일정을 만들기에 모자란 것. 답의 readyToPlan은 답 이후 담고 뺀 것을 모른다.
  missing: DamiMissing[];
  // 지금 조건이 모자라면 담이가 묻고, 다 갖춰졌으면 onPlan을 부른다.
  makePlan: (onPlan: () => void) => void;
}

// 담이 답의 장소 블록과 여행 부품이 함께 쓰는 담기·일정 만들기 동작.
// 담고 뺀 결과는 notify로 알리고, 어디에 띄울지는 화면이 정한다.
export function useDamiPlaceActions(
  chat: ReturnType<typeof useDamiChat>,
  notify: (text: string) => void,
): DamiPlaceActions {
  const app = useAppState();
  const { selectedIds, hasBasketItems, handleToggleContent, setTripRegion, addPlaces } = app;
  const trip = visibleTrip(app, app.decided);
  const ctx: CardContext = {
    selectedIds,
    regionId: trip.selectedRegions[0] ?? null,
    hasBasketItems,
    goneIds: chat.goneIds,
  };
  // 담는 중에 ＋·모두 담기를 또 누르면 지역 확인·담기가 겹친다. 끝날 때까지 다음 탭은 무시한다.
  const addingRef = useRef(false);

  const reportAddFailure = (error: unknown) => {
    console.warn('[dami] 바구니 담기 실패', error);
    notify(ADD_FAILED);
  };

  const runAdd = (task: () => Promise<void>) => {
    // 답·부품·되돌리기를 적용하는 동안 담으면 그 사이 바뀐 지역의 바구니에 섞인다.
    if (addingRef.current || (chat.pending && !chat.awaitingReply)) return;
    addingRef.current = true;
    task()
      .catch(reportAddFailure)
      .finally(() => {
        addingRef.current = false;
      });
  };

  // 다른 지역이면 그 지역으로 바꾼 뒤 담는다(바구니가 비워지므로 차 있으면 먼저 묻는다).
  // 사용자가 그만두면 false.
  const addPlanned = async ({ toAdd, changeRegion }: AddPlan) => {
    if (changeRegion) {
      if (hasBasketItems) {
        // 곧 올 답도 지역을 바꾸겠다고 물을 수 있다. 확인 창이 겹치면 먼저 뜬 창이 옛 바구니를 두고 말하고,
        // 방금 담은 곳까지 비운다.
        if (chat.awaitingReply) {
          notify(ADD_AFTER_REPLY);
          return false;
        }
        const [first] = toAdd;
        const confirmed = await confirmRegionChange({
          from: regionName(ctx.regionId),
          to: regionName(changeRegion) ?? changeRegion,
          count: selectedIds.length,
          placeName: toAdd.length > 1 ? `${first.name} 외 ${toAdd.length - 1}곳` : first.name,
        });
        if (!confirmed) return false;
      }
      await setTripRegion(changeRegion);
    }
    await addPlaces(toAdd);
    return true;
  };

  const toggleCard = async (content: Content) => {
    if (cardActionState(content, ctx).added) {
      // 실패는 handleToggleContent가 알림으로 알리므로 성공했을 때만 안내한다.
      if (await handleToggleContent(content)) {
        notify(`${withEulReul(content.name)} 바구니에서 뺐어요`);
      }
      return;
    }
    const plan = planAdd([content], ctx);
    if (!plan.wanted) return;
    if (!plan.toAdd.length) {
      notify(addNotice(0, plan.wanted));
      return;
    }
    if (await addPlanned(plan)) {
      notify(`${withEulReul(content.name)} 바구니에 담았어요`);
    }
  };

  const addAll = async (contents: Content[]) => {
    const plan = planAdd(contents, ctx);
    const { toAdd, wanted } = plan;
    if (toAdd.length && !(await addPlanned(plan))) return;
    notify(addNotice(toAdd.length, wanted));
  };

  const missing = missingForPlan({
    hasRegion: ctx.regionId !== null,
    hasTripDate: trip.tripDate !== null,
    basketCount: selectedIds.length,
  });

  // 모자라면 담이가 그 조건을 묻는다. 보여 준 카드를 자동으로 담지는 않는다.
  const makePlan = (onPlan: () => void) => {
    if (missing.length) chat.showMissing(missing);
    else onPlan();
  };

  return {
    ctx,
    toggleCard: (content: Content) => runAdd(() => toggleCard(content)),
    addAll: (contents: Content[]) => runAdd(() => addAll(contents)),
    missing,
    makePlan,
  };
}
