import { describe, expect, it } from 'vitest';
import type { Content } from '../../types/content';
import {
  cardActionState,
  changeCardUndoArea,
  isMixedRegionGroup,
  missingForPlan,
} from './damiCardRules';

const card = (id: string, regionId: string) => ({ id, regionId }) as Content;
const place = (id: string, regionId: string) => ({ content: card(id, regionId), reason: '' });

describe('cardActionState', () => {
  it('cardActionState_sameRegion_noConfirm', () => {
    const state = cardActionState(card('a', 'hadong'), {
      selectedIds: ['b'],
      regionId: 'hadong',
      hasBasketItems: true,
    });

    expect(state).toEqual({ showAdd: true, added: false, needsRegionConfirm: false });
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

    expect(state).toEqual({ showAdd: true, added: true, needsRegionConfirm: false });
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

describe('missingForPlan', () => {
  // 답 뒤에 카드를 담아 조건이 채워졌으면, 답의 readyToPlan과 상관없이 일정을 만든다.
  it('missingForPlan_cardsAddedAfterReply_empty', () => {
    expect(missingForPlan({ hasRegion: true, hasTripDate: true, basketCount: 2 })).toEqual([]);
  });

  it('missingForPlan_basketChangedAfterReply_reportsCurrentGaps', () => {
    expect(missingForPlan({ hasRegion: true, hasTripDate: false, basketCount: 1 })).toEqual([
      'TRIP_DATE',
      'PLACES',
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
