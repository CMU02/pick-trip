import { describe, expect, it, vi } from 'vitest';
import type { DamiAction } from '../types/dami';
import { planDamiActions } from './damiActions';

vi.mock('./apiClient', () => ({ apiClient: {} }));

const act = (a: Partial<DamiAction> & Pick<DamiAction, 'type'>): DamiAction => ({
  region: null,
  startDate: null,
  nights: null,
  companion: null,
  styles: null,
  travelModes: null,
  contentIds: null,
  ...a,
});
const none = { regionId: null, hasBasketItems: false };

describe('planDamiActions', () => {
  it('keepsServerOrder', () => {
    const { steps } = planDamiActions(
      [
        act({ type: 'SET_REGION', region: 'HADONG' }),
        act({ type: 'SET_TRIP_DATE', startDate: '2026-12-20', nights: 1 }),
        act({ type: 'ADD_PLACES', contentIds: ['a', 'b'] }),
        act({ type: 'REMOVE_PLACE', contentIds: ['c'] }),
      ],
      none,
    );
    expect(steps.map((s) => s.kind)).toEqual(['region', 'tripDate', 'addPlaces', 'removePlaces']);
    expect(steps[0]).toEqual({ kind: 'region', regionId: 'hadong' });
    expect(steps[1]).toEqual({ kind: 'tripDate', startDate: new Date(2026, 11, 20), nights: 1 });
    expect(steps[2]).toEqual({ kind: 'addPlaces', contentIds: ['a', 'b'] });
  });

  it('mapsCompanionAndStylesBack', () => {
    const { steps } = planDamiActions(
      [
        act({ type: 'SET_COMPANION', companion: 'WITH_CHILD' }),
        act({ type: 'SET_STYLES', styles: ['LESS_WALKING', 'FOOD_FOCUSED', 'UNKNOWN'] }),
        act({ type: 'SET_TRAVEL_MODES', travelModes: ['CAR'] }),
      ],
      none,
    );
    expect(steps).toEqual([
      { kind: 'companion', companion: 'with_kids' },
      { kind: 'styles', styles: ['less_walking', 'food_focused'] },
      { kind: 'travelModes', modes: ['CAR'] },
    ]);
  });

  it('dropsUnknownValues_keepsExplicitNullCompanion', () => {
    const { steps } = planDamiActions(
      [
        act({ type: 'SET_REGION', region: 'SEOUL' }),
        act({ type: 'SET_COMPANION', companion: 'ALONE' }),
        act({ type: 'SET_COMPANION', companion: null }),
        act({ type: 'SET_TRAVEL_MODES', travelModes: ['BIKE' as never] }),
      ],
      none,
    );
    expect(steps).toEqual([{ kind: 'companion', companion: null }]);
  });

  const setRegion = [act({ type: 'SET_REGION', region: 'YEONGJU' })];

  it('regionChangeWithBasket_needsConfirm', () => {
    expect(planDamiActions(setRegion, { regionId: 'hadong', hasBasketItems: true })).toMatchObject({
      needsRegionConfirm: true,
    });
  });

  it('sameRegion_noConfirm', () => {
    expect(planDamiActions(setRegion, { regionId: 'yeongju', hasBasketItems: true })).toMatchObject(
      {
        needsRegionConfirm: false,
        steps: [],
      },
    );
  });

  it('regionChangeEmptyBasket_noConfirm', () => {
    const plan = planDamiActions(setRegion, { regionId: 'hadong', hasBasketItems: false });
    expect(plan.needsRegionConfirm).toBe(false);
    expect(plan.steps).toEqual([{ kind: 'region', regionId: 'yeongju' }]);
  });
});
