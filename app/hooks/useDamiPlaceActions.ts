import { useEffect, useRef, useState } from 'react';
import {
  type CardContext,
  cardActionState,
  missingForPlan,
} from '../components/dami/damiCardRules';
import { useAppState } from '../contexts/AppStateContext';
import type { Content } from '../types/content';
import { withEulReul } from '../utils/josa';
import { confirmRegionChange, type useDamiChat } from './useDamiChat';

const NOTICE_MS = 2200;
const ADD_FAILED = '바구니에 담지 못했어요. 다시 시도해 주세요.';

interface DamiPlaceActions {
  ctx: CardContext;
  // 채팅 위에 잠깐 띄우는 안내 문구. 없으면 null.
  notice: string | null;
  // 담는 중에 또 누른 탭은 무시한다.
  toggleCard: (content: Content) => void;
  addAll: (contents: Content[]) => void;
  // 지금 조건이 모자라면 담이가 묻고, 다 갖춰졌으면 onPlan을 부른다.
  makePlan: (onPlan: () => void) => void;
}

// 담이 답의 장소 블록과 여행 부품이 함께 쓰는 담기·일정 만들기 동작과 안내 문구.
export function useDamiPlaceActions(chat: ReturnType<typeof useDamiChat>): DamiPlaceActions {
  const {
    selectedIds,
    selectedRegions,
    hasBasketItems,
    tripDate,
    handleToggleContent,
    setTripRegion,
    addPlaces,
  } = useAppState();
  const ctx: CardContext = { selectedIds, regionId: selectedRegions[0] ?? null, hasBasketItems };
  // 앱에 공용 토스트가 없어 채팅 위에 잠깐 띄우는 안내로 대신한다.
  const [notice, setNotice] = useState<string | null>(null);
  // 담는 중에 ＋·모두 담기를 또 누르면 지역 확인·담기가 겹친다. 끝날 때까지 다음 탭은 무시한다.
  const addingRef = useRef(false);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  const reportAddFailure = (error: unknown) => {
    console.warn('[dami] 바구니 담기 실패', error);
    setNotice(ADD_FAILED);
  };

  const runAdd = (task: () => Promise<void>) => {
    if (addingRef.current) return;
    addingRef.current = true;
    task()
      .catch(reportAddFailure)
      .finally(() => {
        addingRef.current = false;
      });
  };

  // 여행 지역과 다른 장소는 그 지역으로 바꾼 뒤 담는다(바구니가 비워지므로 차 있으면 먼저 묻는다).
  // 같은 지역 안에서 담고 빼는 것은 다른 화면과 같은 handleToggleContent로 한다.
  const toggleCard = async (content: Content) => {
    const { added, needsRegionConfirm } = cardActionState(content, ctx);
    if (added || content.regionId === ctx.regionId) {
      // 실패는 handleToggleContent가 알림으로 알리므로 성공했을 때만 안내한다.
      if (await handleToggleContent(content)) {
        setNotice(`${withEulReul(content.name)} 바구니${added ? '에서 뺐어요' : '에 담았어요'}`);
      }
      return;
    }
    if (needsRegionConfirm && !(await confirmRegionChange())) return;
    await setTripRegion(content.regionId);
    await addPlaces([content]);
    setNotice(`${withEulReul(content.name)} 바구니에 담았어요`);
  };

  // 지역이 섞이거나 담을 수 있는 카드가 없는 묶음에서는 버튼을 숨기므로 여기 오는 카드는 한 지역이다.
  const addAll = async (contents: Content[]) => {
    const addable = contents.filter((c) => cardActionState(c, ctx).showAdd);
    const [first] = addable;
    // 지역을 바꾸면 바구니가 비워지므로 이미 담긴(✓) 카드도 다시 담는다.
    const changeRegion = first !== undefined && first.regionId !== ctx.regionId;
    const toAdd = changeRegion ? addable : addable.filter((c) => !selectedIds.includes(c.id));
    if (!toAdd.length) {
      setNotice('이미 모두 담았어요');
      return;
    }
    if (changeRegion) {
      if (hasBasketItems && !(await confirmRegionChange())) return;
      await setTripRegion(first.regionId);
    }
    await addPlaces(toAdd);
    setNotice(`${toAdd.length}곳을 바구니에 담았어요`);
  };

  // 지금 바구니·조건으로 판단한다(답의 readyToPlan은 답 이후 담고 뺀 것을 모른다).
  // 모자라면 담이가 그 조건을 묻는다. 보여 준 카드를 자동으로 담지는 않는다.
  const makePlan = (onPlan: () => void) => {
    const missing = missingForPlan({
      hasRegion: ctx.regionId !== null,
      hasTripDate: tripDate !== null,
      basketCount: selectedIds.length,
    });
    if (missing.length) chat.showMissing(missing);
    else onPlan();
  };

  return {
    ctx,
    notice,
    toggleCard: (content: Content) => runAdd(() => toggleCard(content)),
    addAll: (contents: Content[]) => runAdd(() => addAll(contents)),
    makePlan,
  };
}
