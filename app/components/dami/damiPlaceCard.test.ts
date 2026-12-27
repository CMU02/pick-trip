import { describe, expect, it, vi } from 'vitest';
import type { Content } from '../../types/content';
import type { DamiReply } from '../../types/dami';
import { createDamiChange, type DamiChange, type DamiSnapshot } from '../../utils/damiChanges';
import {
  addableCount,
  addNotice,
  BASKET_LIMIT,
  cardActionState,
  cardAddMode,
  changeCardUndoArea,
  isMixedRegionGroup,
  localButton,
  missingForPlan,
  planAdd,
  replyHeadline,
} from './damiCardRules';

vi.mock('../../services/apiClient', () => ({ apiClient: {} }));

const card = (id: string, regionId: string) => ({ id, regionId }) as Content;
const place = (id: string, regionId: string) => ({ content: card(id, regionId), reason: '' });

describe('cardActionState', () => {
  it('cardActionState_sameRegion_noConfirm', () => {
    const state = cardActionState(card('a', 'hadong'), {
      selectedIds: ['b'],
      regionId: 'hadong',
      hasBasketItems: true,
    });

    expect(state).toEqual({
      showAdd: true,
      added: false,
      gone: false,
      needsRegionConfirm: false,
    });
  });

  it('cardActionState_otherRegionWithBasket_needsConfirm', () => {
    const state = cardActionState(card('a', 'yeongju'), {
      selectedIds: ['b'],
      regionId: 'hadong',
      hasBasketItems: true,
    });

    expect(state.needsRegionConfirm).toBe(true);
  });

  it('cardActionState_otherRegionEmptyBasket_noConfirm', () => {
    const state = cardActionState(card('a', 'yeongju'), {
      selectedIds: [],
      regionId: 'hadong',
      hasBasketItems: false,
    });

    expect(state.needsRegionConfirm).toBe(false);
  });

  it('cardActionState_alreadyAdded_marksAddedWithoutConfirm', () => {
    const state = cardActionState(card('a', 'yeongju'), {
      selectedIds: ['a'],
      regionId: 'hadong',
      hasBasketItems: true,
    });

    expect(state).toEqual({
      showAdd: true,
      added: true,
      gone: false,
      needsRegionConfirm: false,
    });
  });

  it('cardActionState_unsupportedRegion_hidesAdd', () => {
    const state = cardActionState(card('a', 'seoul'), {
      selectedIds: [],
      regionId: null,
      hasBasketItems: false,
    });

    expect(state.showAdd).toBe(false);
  });
});

describe('cardAddMode', () => {
  it('휴무 단계에서는 담지 않은 곳만 바꿀 수 있다', () => {
    expect(cardAddMode('CLOSED', { showAdd: true, added: false })).toBe('swap');
    expect(cardAddMode('CLOSED', { showAdd: true, added: true })).toBe('none');
    // 없어진 곳
    expect(cardAddMode('CLOSED', { showAdd: false, added: false })).toBe('none');
  });

  it.each([null, 'REGION', 'PLACES', 'DATE', 'PLAN'] as const)('%s는 지금과 같다', (step) => {
    expect(cardAddMode(step, { showAdd: true, added: false })).toBe('add');
    expect(cardAddMode(step, { showAdd: true, added: true })).toBe('add');
    expect(cardAddMode(step, { showAdd: false, added: false })).toBe('none');
  });
});

describe('replyHeadline', () => {
  const trip = (companion: DamiSnapshot['companion']): DamiSnapshot => ({
    selectedRegions: ['hadong'],
    tripDate: null,
    dayStartTimesByDay: {},
    companion,
    stylePrefs: [],
    travelModes: [],
    startContentId: null,
    basketItems: [],
  });
  const message = (undo: DamiChange['undo'], before: DamiSnapshot['companion']) => {
    const change = createDamiChange({
      before: trip(before),
      after: trip('whole_family'),
      noteBefore: null,
      noteAfter: null,
      actions: [],
    });
    return {
      role: 'dami' as const,
      reply: { text: '바꿨어요.', mood: 'happy' } as DamiReply,
      change: change && { ...change, undo },
    };
  };

  it('says it was put back only after undo', () => {
    expect(replyHeadline(message('available', 'with_kids'))).toEqual({
      text: '바꿨어요.',
      mood: 'happy',
    });
    expect(replyHeadline(message('undone', 'with_kids'))).toEqual({
      text: '원래대로 돌려놨어요.',
      mood: 'neutral',
    });
  });
});

describe('localButton', () => {
  const ctx = { selectedIds: [], regionId: 'hadong', hasBasketItems: false };
  const view = { canRetry: true, quickActions: false, onMap: false, ctx };

  it('the dashboard chat keeps its own wording', () => {
    expect(localButton({ kind: 'explore' }, view)?.label).toBe('직접 담기(탐색)');
    // 지도에서는 지난 말풍선에서도 같은 말을 쓴다.
    expect(localButton({ kind: 'explore' }, { ...view, onMap: true })?.label).toBe('직접 찾아보기');
  });

  it('buttons that continue the talk are only for the map', () => {
    expect(localButton({ kind: 'pickDate' }, view)).toBeNull();
    expect(
      localButton({ kind: 'pickDate' }, { ...view, onMap: true, quickActions: true })?.label,
    ).toBe('날짜 정하기');
  });
});

describe('planAdd', () => {
  const ids = (n: number, prefix = 'x') => Array.from({ length: n }, (_, i) => `${prefix}${i}`);
  const cards = (n: number, regionId = 'hadong') => ids(n, 'c').map((id) => card(id, regionId));
  const ctx = (selectedIds: string[], regionId: string | null = 'hadong') => ({
    selectedIds,
    regionId,
    hasBasketItems: selectedIds.length > 0,
  });

  it('adds only what is not in the basket yet', () => {
    const plan = planAdd(cards(4), ctx(['c0', 'c2']));
    expect(plan.toAdd.map((c) => c.id)).toEqual(['c1', 'c3']);
    expect(plan).toMatchObject({ changeRegion: null, wanted: 2 });
    expect(addNotice(plan.toAdd.length, plan.wanted)).toBe('2곳을 바구니에 담았어요');
  });

  it('stops at the basket limit', () => {
    const plan = planAdd(cards(4), ctx(ids(BASKET_LIMIT - 3)));
    expect(plan.toAdd).toHaveLength(3);
    expect(addNotice(plan.toAdd.length, plan.wanted)).toBe('바구니가 가득 차서 3곳만 담았어요');

    const full = planAdd(cards(1), ctx(ids(BASKET_LIMIT)));
    expect(addNotice(full.toAdd.length, full.wanted)).toBe('바구니가 가득 차서 담지 못했어요');
  });

  it('another region empties the basket first, so the limit starts over', () => {
    const plan = planAdd(cards(4, 'yeongju'), ctx([...ids(BASKET_LIMIT - 1), 'c0']));
    expect(plan.changeRegion).toBe('yeongju');
    expect(plan.toAdd).toHaveLength(4);
  });

  it('nothing left to add', () => {
    const plan = planAdd(cards(2), ctx(['c0', 'c1']));
    expect(addNotice(plan.toAdd.length, plan.wanted)).toBe('이미 모두 담았어요');
  });

  it('never mixes regions and skips unsupported ones', () => {
    const plan = planAdd(
      [card('s', 'seoul'), card('a', 'hadong'), card('b', 'yeongju')],
      ctx([], null),
    );
    expect(plan.toAdd.map((c) => c.id)).toEqual(['a']);
    expect(plan.changeRegion).toBe('hadong');
    expect(planAdd([card('s', 'seoul')], ctx(['x'])).changeRegion).toBeNull();
  });
});

describe('missingForPlan', () => {
  // 답 뒤에 카드를 담아 조건이 채워졌으면, 답의 readyToPlan과 상관없이 일정을 만든다.
  it('missingForPlan_cardsAddedAfterReply_empty', () => {
    expect(missingForPlan({ hasRegion: true, hasTripDate: true, basketCount: 2 })).toEqual([]);
  });

  it('missingForPlan_basketChangedAfterReply_reportsCurrentGaps', () => {
    expect(missingForPlan({ hasRegion: true, hasTripDate: false, basketCount: 1 })).toEqual([
      'PLACES',
      'TRIP_DATE',
    ]);
  });

  it('missingForPlan_nothingYet_regionThenPlacesThenDate', () => {
    expect(missingForPlan({ hasRegion: false, hasTripDate: false, basketCount: 0 })).toEqual([
      'REGION',
      'PLACES',
      'TRIP_DATE',
    ]);
  });

  it('missingForPlan_noRegion_reportsRegion', () => {
    expect(missingForPlan({ hasRegion: false, hasTripDate: true, basketCount: 0 })).toEqual([
      'REGION',
      'PLACES',
    ]);
  });
});

describe('isMixedRegionGroup', () => {
  it('isMixedRegionGroup_detectsTwoRegions', () => {
    expect(isMixedRegionGroup([place('a', 'hadong'), place('b', 'yeongju')])).toBe(true);
  });

  it('isMixedRegionGroup_singleRegion_false', () => {
    expect(isMixedRegionGroup([place('a', 'hadong'), place('b', 'hadong')])).toBe(false);
    expect(isMixedRegionGroup([])).toBe(false);
  });
});

describe('changeCardUndoArea', () => {
  const live = { isLatest: true, pending: false };

  it('changeCardUndoArea_undone_keptEvenWhenNotLatest', () => {
    expect(changeCardUndoArea({ undo: 'undone' }, { isLatest: false, pending: false })).toBe(
      'undone',
    );
  });

  it('changeCardUndoArea_notLatest_none', () => {
    for (const undo of ['available', 'stayLimit', 'changed', 'failed'] as const) {
      expect(changeCardUndoArea({ undo }, { isLatest: false, pending: false })).toBe('none');
    }
  });

  it('changeCardUndoArea_latestAvailable_buttonOrDisabledWhilePending', () => {
    expect(changeCardUndoArea({ undo: 'available' }, live)).toBe('button');
    expect(changeCardUndoArea({ undo: 'available' }, { isLatest: true, pending: true })).toBe(
      'button-disabled',
    );
  });

  it('changeCardUndoArea_latestOtherStates_passThrough', () => {
    for (const undo of ['stayLimit', 'changed', 'failed'] as const) {
      expect(changeCardUndoArea({ undo }, live)).toBe(undo);
    }
  });
});

describe('지금은 없는 장소', () => {
  const ctx = { selectedIds: [], regionId: 'hadong', hasBasketItems: false, goneIds: ['1'] };

  it('담기에서 빠지고, 모두 담기의 수에도 들지 않는다', () => {
    expect(cardActionState(card('1', 'hadong'), ctx)).toMatchObject({ showAdd: false, gone: true });
    expect(cardActionState(card('2', 'hadong'), ctx)).toMatchObject({ showAdd: true, gone: false });
    expect(planAdd([card('1', 'hadong'), card('2', 'hadong')], ctx).toAdd.map((c) => c.id)).toEqual(
      ['2'],
    );
    expect(
      addableCount([{ content: card('1', 'hadong') }, { content: card('2', 'hadong') }], ctx),
    ).toBe(1);
  });

  it('다시 연 대화의 카드에는 되돌리기가 없다', () => {
    expect(changeCardUndoArea({ undo: 'expired' }, { isLatest: true, pending: false })).toBe(
      'none',
    );
  });
});
