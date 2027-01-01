import { useEffect, useRef } from 'react';
import {
  type AddPlan,
  addNotice,
  type CardContext,
  cardActionState,
  missingForPlan,
  planAdd,
} from '../components/dami/damiCardRules';
import { basketCount, DECIDE_TEXT, MIN_PLACES, swapText } from '../components/dami/stepButtons';
import { REGIONS } from '../constants/regions';
import { useAppState } from '../contexts/AppStateContext';
import type { Content } from '../types/content';
import type { DamiMissing } from '../types/dami';
import { withEulReul } from '../utils/josa';
import { visibleTrip } from '../utils/tripDecided';
import { confirmRegionChange, type useDamiChat } from './useDamiChat';

const ADD_FAILED = '바구니에 담지 못했어요. 다시 시도해 주세요';
const ADD_AFTER_REPLY = '담이가 답한 뒤에 지역을 바꿔 담을 수 있어요';

// 담은 곳이 앱 상태에 보일 때까지 기다릴 렌더 수. 상태와 상관없는 렌더가 먼저 올 수 있다.
const MAX_COMMITS = 3;

const regionName = (id: string | null) => REGIONS.find((region) => region.id === id)?.name ?? null;

// already 새로 담을 곳이 없음, cancelled 지역 변경을 그만둠, full 가득 차 한 곳도 못 담음,
// busy 다른 담기나 적용이 끝나지 않아 시작하지 않음
export type AddResult = 'added' | 'already' | 'cancelled' | 'failed' | 'full' | 'busy';

export interface DamiPlaceActions {
  ctx: CardContext;
  // 담는 중에 또 누른 탭은 무시한다.
  toggleCard: (content: Content) => void;
  // 'added'는 담은 곳이 앱 상태에 보인 뒤에 돌려준다.
  addAll: (contents: Content[]) => Promise<AddResult>;
  // 장소를 정한다. 담은 곳이 없으면 추천한 곳을 모두 담고 나서 담이에게 말한다.
  decide: (contents: Content[]) => void;
  // 쉬는 곳을 이곳으로 바꿔 달라고 담이에게 말한다. 바구니는 담이의 답이 바꾼다.
  swap: (content: Content) => void;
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
  // 담이에게 보내는 말을 화면이 맡는다(지도 범위를 함께 싣는 등). 없으면 chat.send로 보낸다.
  onSend?: (text: string) => unknown,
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
  const decidingRef = useRef(false);
  // 담기를 기다리는 동안 이 함수의 selectedIds는 옛 값이라, 렌더된 최신 값을 따로 읽는다.
  const selectedRef = useRef(selectedIds);
  useEffect(() => {
    selectedRef.current = selectedIds;
  });

  const send =
    onSend ??
    ((text: string) => {
      chat.send(text).catch((error) => console.warn('[dami] 전송 실패', error));
    });

  const reportAddFailure = (error: unknown) => {
    console.warn('[dami] 바구니 담기 실패', error);
    notify(ADD_FAILED);
  };

  const runAdd = async <T>(task: () => Promise<T>): Promise<T | 'failed' | 'busy'> => {
    // 답·부품·되돌리기를 적용하는 동안 담으면 그 사이 바뀐 지역의 바구니에 섞인다.
    if (addingRef.current || (chat.pending && !chat.awaitingReply)) return 'busy';
    addingRef.current = true;
    try {
      return await task();
    } catch (error) {
      reportAddFailure(error);
      return 'failed';
    } finally {
      addingRef.current = false;
    }
  };

  const waitUntilShown = async (contents: Content[]) => {
    const shown = () => contents.every(({ id }) => selectedRef.current.includes(id));
    for (let i = 0; i < MAX_COMMITS && !shown(); i++) await chat.waitForCommit();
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

  const addAll = async (contents: Content[]): Promise<AddResult> => {
    const plan = planAdd(contents, ctx);
    const { toAdd, wanted } = plan;
    if (toAdd.length && !(await addPlanned(plan))) return 'cancelled';
    notify(addNotice(toAdd.length, wanted));
    if (!toAdd.length) return wanted ? 'full' : 'already';
    await waitUntilShown(toAdd);
    return 'added';
  };

  const addThenDecide = async (contents: Content[]) => {
    const epoch = app.getDamiEpoch();
    // 거절했을 때 바구니만 바뀌어 있지 않게, 담기 전에 묻는다.
    if (!(await chat.allowed())) return;
    const result = await runAdd(() => addAll(contents));
    if (result !== 'added' && result !== 'already') return;
    // 담는 사이에 새 대화를 시작했거나 다른 말을 보냈으면 이 말은 맞지 않는다.
    if (app.getDamiEpoch() !== epoch || chat.isPending()) return;
    if (selectedRef.current.length >= MIN_PLACES) send(DECIDE_TEXT);
  };

  const decide = (contents: Content[]) => {
    // 렌더를 기다리지 않은 값으로 보아 연달아 눌러도 한 번만 보낸다.
    // 빼는 중에 정하면 담이가 빼기 전의 바구니로 답한다.
    if (decidingRef.current || addingRef.current || chat.isPending()) return;
    const count = basketCount(contents, ctx);
    if (count >= MIN_PLACES) {
      send(DECIDE_TEXT);
      return;
    }
    if (count > 0) return;
    decidingRef.current = true;
    addThenDecide(contents)
      .catch((error) => console.warn('[dami] 장소 정하기 실패', error))
      .finally(() => {
        decidingRef.current = false;
      });
  };

  const swap = ({ name }: Content) => {
    // 렌더를 기다리지 않은 값으로 보아 연달아 눌러도 한 번만 보낸다.
    if (addingRef.current || chat.isPending()) return;
    send(swapText(name));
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
    toggleCard: (content: Content) => {
      runAdd(() => toggleCard(content)).catch(reportAddFailure);
    },
    addAll: (contents: Content[]) => runAdd(() => addAll(contents)),
    decide,
    swap,
    missing,
    makePlan,
  };
}
