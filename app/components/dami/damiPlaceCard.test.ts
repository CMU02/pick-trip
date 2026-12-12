import { describe, expect, it } from 'vitest';
import type { Content } from '../../types/content';
import { cardActionState, isMixedRegionGroup, missingForPlan } from './damiCardRules';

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
  it('missingForPlan_readyBasket_empty', () => {
    expect(missingForPlan({ hasTripDate: true, basketCount: 2 })).toEqual([]);
  });

  it('missingForPlan_basketChangedAfterReply_reportsCurrentGaps', () => {
    expect(missingForPlan({ hasTripDate: false, basketCount: 1 })).toEqual(['TRIP_DATE', 'PLACES']);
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
