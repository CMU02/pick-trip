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
  priority: null,
  stayMinutes: null,
  departTime: null,
  ...a,
});
const none = { regionId: null, hasBasketItems: false, tripDate: null };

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
    expect(
      planDamiActions(setRegion, { regionId: 'hadong', hasBasketItems: true, tripDate: null }),
    ).toMatchObject({
      needsRegionConfirm: true,
    });
  });

  it('sameRegion_noConfirm', () => {
    expect(
      planDamiActions(setRegion, { regionId: 'yeongju', hasBasketItems: true, tripDate: null }),
    ).toMatchObject({
      needsRegionConfirm: false,
      steps: [],
    });
  });

  it('regionChangeEmptyBasket_noConfirm', () => {
    const plan = planDamiActions(setRegion, {
      regionId: 'hadong',
      hasBasketItems: false,
      tripDate: null,
    });
    expect(plan.needsRegionConfirm).toBe(false);
    expect(plan.steps).toEqual([{ kind: 'region', regionId: 'yeongju' }]);
  });

  it('sources_followSteps_withoutRefusedActions', () => {
    const refused = act({ type: 'SET_DEPART_TIME', departTime: '03:00' });
    const region = act({ type: 'SET_REGION', region: 'YEONGJU' });
    const remove = act({ type: 'REMOVE_PLACE', contentIds: ['a'] });
    const plan = planDamiActions([region, refused, remove], {
      regionId: null,
      hasBasketItems: false,
      tripDate: null,
    });
    expect(plan.steps.map((s) => s.kind)).toEqual(['region', 'removePlaces']);
    expect(plan.sources).toEqual([region, remove]);
  });

  it('plan_departTime', () => {
    const plan = (t: string) =>
      planDamiActions([act({ type: 'SET_DEPART_TIME', departTime: t })], none).steps;
    expect(plan('10:00')).toEqual([{ kind: 'departTime', time: '10:00' }]);
    expect(plan('10:00:00')).toEqual([{ kind: 'departTime', time: '10:00' }]);
  });

  it('plan_departTime_outOfRangeSkipped', () => {
    const plan = (t: string | null) =>
      planDamiActions([act({ type: 'SET_DEPART_TIME', departTime: t })], none).steps;
    for (const t of [null, '10시', '25:99', '04:59', '18:01', '10:75', '04:60', '17:60'])
      expect(plan(t)).toEqual([]);
    expect(plan('05:00')).toHaveLength(1);
    expect(plan('18:00')).toHaveLength(1);
  });

  it('plan_priority_mapsApiValue', () => {
    const plan = (p: string) =>
      planDamiActions([act({ type: 'SET_PRIORITY', contentIds: ['a'], priority: p })], none).steps;
    expect(plan('MUST_VISIT')).toEqual([{ kind: 'priority', contentIds: ['a'], priority: 'must' }]);
    expect(plan('PREFERRED')).toEqual([{ kind: 'priority', contentIds: ['a'], priority: 'good' }]);
    expect(plan('OPTIONAL')).toEqual([
      { kind: 'priority', contentIds: ['a'], priority: 'optional' },
    ]);
    expect(plan('WHATEVER')).toEqual([]);
  });

  it('plan_stayMinutes_range', () => {
    const plan = (m: number) =>
      planDamiActions([act({ type: 'SET_STAY_MINUTES', contentIds: ['a'], stayMinutes: m })], none)
        .steps;
    expect(plan(120)).toEqual([{ kind: 'stayMinutes', contentIds: ['a'], minutes: 120 }]);
    for (const m of [9, 481, 1.5]) expect(plan(m)).toEqual([]);
  });

  it('plan_sameTripDate_skipped', () => {
    const tripDate = {
      startDate: new Date(2026, 11, 20),
      durationType: '1night' as const,
      nights: 1,
    };
    const date = (nights: number) =>
      planDamiActions([act({ type: 'SET_TRIP_DATE', startDate: '2026-12-20', nights })], {
        ...none,
        tripDate,
      }).steps;
    expect(date(1)).toEqual([]);
    expect(date(2)).toHaveLength(1);
  });

  it('plan_keepsServerOrder_detailEdits', () => {
    const { steps } = planDamiActions(
      [
        act({ type: 'SET_TRIP_DATE', startDate: '2026-12-20', nights: 2 }),
        act({ type: 'SET_DEPART_TIME', departTime: '10:00' }),
        act({ type: 'SET_PRIORITY', contentIds: ['a'], priority: 'MUST_VISIT' }),
      ],
      none,
    );
    expect(steps.map((s) => s.kind)).toEqual(['tripDate', 'departTime', 'priority']);
  });
});
