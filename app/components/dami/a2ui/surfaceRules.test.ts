import { describe, expect, it, vi } from 'vitest';
import type { Content } from '../../../types/content';
import type { DamiReply } from '../../../types/dami';
import type { DamiPart, DamiSurface, DamiSurfaceValues } from '../../../types/damiSurface';
import {
  askedNightsOf,
  chosenNightsOf,
  companionTapAction,
  formatDamiTripRange,
  nextDateSelection,
  nextNightsSelection,
  nightOptions,
  placeCardPlaces,
  planPreviewLines,
  replyLayout,
  sameTripDate,
  stayLabel,
  surfaceDateAction,
  surfaceValues,
} from './surfaceRules';

vi.mock('../../../services/apiClient', () => ({ apiClient: {} }));

const content = (id: string): Content => ({ id, regionId: 'hadong', name: `장소${id}` }) as Content;
const place = (id: string) => ({ content: content(id), reason: `이유${id}` });

const placeCardPart = (placeIds: string[]): Extract<DamiPart, { kind: 'PlaceCard' }> => ({
  kind: 'PlaceCard',
  id: 'c1',
  placeIds,
});
const comparePart = (a: string, b: string): DamiPart => ({
  kind: 'PlaceCompare',
  id: 'c2',
  placeIds: [a, b],
  recommendId: null,
  reason: null,
});

const surface = (parts: DamiPart[], placeIds: string[] = []): DamiSurface => ({
  surfaceId: 'dami-1',
  parts,
  places: Object.fromEntries(placeIds.map((id) => [id, place(id)])),
  compareFacts: {},
  trip: { startDate: null, nights: null, companion: null, travelModes: [] },
});

const reply = (places: string[], s: DamiSurface | null): DamiReply => ({
  text: '안녕',
  mood: 'neutral',
  places: places.map(place),
  actions: [],
  suggestions: [],
  missing: [],
  readyToPlan: false,
  conditions: null,
  step: null,
  companionNote: null,
  surface: s,
});

const emptyValues: DamiSurfaceValues = {
  tripDate: null,
  companion: null,
  travelModes: [],
  basket: [],
};

describe('replyLayout', () => {
  it('uses the fixed screen when there is no surface', () => {
    const r = reply(['1', '2'], null);
    expect(replyLayout(r)).toEqual({
      fixedPlaces: r.places,
      showBlockPlanButton: true,
      showFixedPlanButton: true,
      showSuggestions: true,
    });
  });

  it('places shown in fixed block when PlaceCard part was dropped', () => {
    const r = reply(['1', '2', '3', '4'], surface([comparePart('2', '3')], ['2', '3']));
    const layout = replyLayout(r);
    expect(layout.fixedPlaces.map((p) => p.content.id)).toEqual(['1', '4']);
    expect(layout.showBlockPlanButton).toBe(true);
    expect(layout.showSuggestions).toBe(true);
  });

  it('keeps every place in the fixed block when the surface has no compare', () => {
    const r = reply(['1', '2'], surface([{ kind: 'DatePicker', id: 'c1' }]));
    expect(replyLayout(r).fixedPlaces).toEqual(r.places);
  });

  it('hides the fixed block when only compared places remain', () => {
    const r = reply(['2', '3'], surface([comparePart('2', '3')], ['2', '3']));
    expect(replyLayout(r).fixedPlaces).toEqual([]);
  });

  it('moves places into the PlaceCard part', () => {
    const r = reply(['1', '2'], surface([placeCardPart(['1', '2'])], ['1', '2']));
    expect(replyLayout(r).fixedPlaces).toEqual([]);
  });

  it('keeps places the PlaceCard part does not cover in the fixed block', () => {
    const r = reply(['1', '2', '3'], surface([placeCardPart(['1', '9'])], ['1']));
    expect(replyLayout(r).fixedPlaces.map((p) => p.content.id)).toEqual(['2', '3']);
  });

  it('keeps compared places in the fixed block when only the compare part was dropped', () => {
    const r = reply(['1', '2', '3'], surface([placeCardPart(['1'])], ['1', '2', '3']));
    expect(replyLayout(r).fixedPlaces.map((p) => p.content.id)).toEqual(['2', '3']);
  });

  it('hides the fixed block when PlaceCard and compare cover every place', () => {
    const r = reply(
      ['1', '2', '3'],
      surface([placeCardPart(['1']), comparePart('2', '3')], ['1', '2', '3']),
    );
    expect(replyLayout(r).fixedPlaces).toEqual([]);
  });

  it('shows the plan button only once when the fixed block and PlaceCard both render', () => {
    const r = reply(['1', '2', '3'], surface([placeCardPart(['1'])], ['1', '2', '3']));
    const layout = replyLayout(r);
    expect(layout.showBlockPlanButton).toBe(true);
    expect(layout.showFixedPlanButton).toBe(false);
  });

  it('keeps the fixed plan button when the PlaceCard part renders no place', () => {
    const r = reply(['1', '2'], surface([placeCardPart(['9'])], ['1']));
    expect(replyLayout(r).showFixedPlanButton).toBe(true);
  });

  it('shows plan buttons only at the PLAN step when the reply has a step', () => {
    const at = (step: DamiReply['step'], s: DamiSurface | null) => {
      const layout = replyLayout({ ...reply(['1'], s), step });
      return [layout.showBlockPlanButton, layout.showFixedPlanButton];
    };
    for (const s of [null, surface([placeCardPart(['9'])], ['1'])]) {
      expect(at('PLAN', s)).toEqual([true, true]);
      expect(at('PLACES', s)).toEqual([false, false]);
      expect(at('CLOSED', s)).toEqual([false, false]);
    }
  });

  it('keeps the fixed plan button without a surface', () => {
    expect(replyLayout(reply(['1'], null)).showFixedPlanButton).toBe(true);
  });

  it('hides the block plan button when PrimaryButton is present', () => {
    const r = reply(['1'], surface([{ kind: 'PrimaryButton', id: 'c1' }]));
    expect(replyLayout(r).showBlockPlanButton).toBe(false);
    expect(replyLayout(r).showSuggestions).toBe(true);
  });

  it('hides suggestions when AskDami is present', () => {
    const r = reply(
      ['1'],
      surface([{ kind: 'AskDami', id: 'c1', question: '1박이면 충분해?', userMessage: '1박?' }]),
    );
    expect(replyLayout(r).showSuggestions).toBe(false);
    expect(replyLayout(r).showBlockPlanButton).toBe(true);
  });
});

describe('placeCardPlaces', () => {
  it('follows placeIds order and skips unknown ids', () => {
    const s = surface([], ['1', '2']);
    const places = placeCardPlaces(s, placeCardPart(['2', '9', '1']));
    expect(places).toEqual([place('2'), place('1')]);
  });
});

describe('nextDateSelection', () => {
  const today = '2027-05-01';

  it('first tap only picks the start', () => {
    expect(nextDateSelection(null, '2027-05-01', today)).toEqual({
      pendingStart: '2027-05-01',
      apply: null,
      tooLong: false,
    });
  });

  it('second tap applies the range once', () => {
    expect(nextDateSelection('2027-05-01', '2027-05-03', today)).toEqual({
      pendingStart: null,
      apply: { startDate: '2027-05-01', nights: 2 },
      tooLong: false,
    });
  });

  it('same day twice is a day trip', () => {
    expect(nextDateSelection('2027-05-02', '2027-05-02', today)).toEqual({
      pendingStart: null,
      apply: { startDate: '2027-05-02', nights: 0 },
      tooLong: false,
    });
  });

  it('an earlier day becomes the new start', () => {
    expect(nextDateSelection('2027-05-05', '2027-05-03', today)).toEqual({
      pendingStart: '2027-05-03',
      apply: null,
      tooLong: false,
    });
  });

  it('a range over 30 nights keeps the start and reports it', () => {
    const tooLong = nextDateSelection('2027-05-01', '2027-06-01', today);
    expect(tooLong).toEqual({ pendingStart: '2027-05-01', apply: null, tooLong: true });
    // 끝나는 날만 다시 고르면 바로 적용된다.
    expect(nextDateSelection(tooLong.pendingStart, '2027-05-02', today)).toEqual({
      pendingStart: null,
      apply: { startDate: '2027-05-01', nights: 1 },
      tooLong: false,
    });
  });

  it('allows exactly 30 nights', () => {
    expect(nextDateSelection('2027-05-01', '2027-05-31', today)).toEqual({
      pendingStart: null,
      apply: { startDate: '2027-05-01', nights: 30 },
      tooLong: false,
    });
  });

  it('ignores a past day', () => {
    expect(nextDateSelection(null, '2027-04-30', today)).toEqual({
      pendingStart: null,
      apply: null,
      tooLong: false,
    });
    expect(nextDateSelection('2027-05-02', '2027-04-30', today)).toEqual({
      pendingStart: '2027-05-02',
      apply: null,
      tooLong: false,
    });
  });

  it('drops a start left over from a past day even when the tap is also past', () => {
    expect(nextDateSelection('2027-04-30', '2027-04-29', today)).toEqual({
      pendingStart: null,
      apply: null,
      tooLong: false,
    });
  });

  it('treats a start left over from a past day as absent', () => {
    expect(nextDateSelection('2027-04-30', '2027-05-03', today)).toEqual({
      pendingStart: '2027-05-03',
      apply: null,
      tooLong: false,
    });
  });
});

describe('박 수가 정해진 달력', () => {
  const today = '2027-01-10';

  it('떠나는 날을 한 번 누르면 바로 적용한다', () => {
    const applied = (startDate: string, nights: number) => ({
      pendingStart: null,
      apply: { startDate, nights },
      tooLong: false,
    });
    expect(nextDateSelection(null, '2027-01-11', today, 1)).toEqual(applied('2027-01-11', 1));
    expect(nextDateSelection(null, today, today, 0)).toEqual(applied(today, 0));
    // 달을 넘기는 여행도 한 번이면 된다.
    expect(nextDateSelection(null, '2027-01-31', today, 2)).toEqual(applied('2027-01-31', 2));
  });

  it('지난 날은 적용하지 않고, 박 수가 없으면 두 번 눌러 고른다', () => {
    const nothing = { pendingStart: null, apply: null, tooLong: false };
    expect(nextDateSelection(null, '2027-01-09', today, 1)).toEqual(nothing);
    expect(nextDateSelection(null, '2027-01-11', today, null)).toEqual({
      ...nothing,
      pendingStart: '2027-01-11',
    });
  });

  it('고른 칩을 다시 누르면 풀리고, 다른 칩을 누르면 옮겨 간다', () => {
    expect(nextNightsSelection(1, 1, null, today)).toEqual({ nights: null, apply: null });
    expect(nextNightsSelection(1, 2, null, today)).toEqual({ nights: 2, apply: null });
  });

  it('떠나는 날을 먼저 골랐으면 칩을 누를 때 적용한다', () => {
    expect(nextNightsSelection(null, 2, '2027-01-11', today)).toEqual({
      nights: 2,
      apply: { startDate: '2027-01-11', nights: 2 },
    });
    expect(nextNightsSelection(null, 2, '2027-01-09', today)).toEqual({ nights: 2, apply: null });
  });

  it('여행 날짜가 있으면 그 박 수를, 없으면 받은 박 수를 골라 둔다', () => {
    const tripDate = { startDate: '2027-01-11', nights: 3 };
    expect(chosenNightsOf(1, null)).toBe(1);
    expect(chosenNightsOf(0, null)).toBe(0);
    expect(chosenNightsOf(1, tripDate)).toBe(3);
    // 받은 박 수가 없는 달력은 칩을 두지 않는다.
    expect(chosenNightsOf(null, tripDate)).toBeNull();
  });

  it('칩은 셋이고, 받은 값이나 지금 박 수가 셋에 없으면 더한다', () => {
    expect(nightOptions(1, null)).toEqual([0, 1, 2]);
    expect(nightOptions(4, null)).toEqual([0, 1, 2, 4]);
    expect(nightOptions(5, { startDate: '2027-01-11', nights: 3 })).toEqual([0, 1, 2, 3, 5]);
    expect(nightOptions(null, null)).toEqual([]);
  });

  it('단계를 보내지 않는 답의 달력은 박 수를 쓰지 않는다', () => {
    const asked = surface([{ kind: 'DatePicker', id: 'c1' }]);
    asked.trip.nights = 1;
    expect(askedNightsOf({ step: 'DATE', surface: asked })).toBe(1);
    expect(askedNightsOf({ step: null, surface: asked })).toBeNull();
    expect(askedNightsOf({ step: 'DATE', surface: null })).toBeNull();
  });

  it('이미 정한 날짜와 같은지 떠나는 날과 박 수를 함께 본다', () => {
    const tripDate = { startDate: '2027-01-11', nights: 1 };
    expect(sameTripDate(tripDate, '2027-01-11', 1)).toBe(true);
    expect(sameTripDate(tripDate, '2027-01-11', 2)).toBe(false);
    expect(sameTripDate(tripDate, '2027-01-12', 1)).toBe(false);
    expect(sameTripDate(null, '2027-01-11', 1)).toBe(false);
  });
});

describe('formatDamiTripRange', () => {
  it('formats an overnight range', () => {
    expect(formatDamiTripRange('2027-05-01', 1)).toBe('5월 1일(토) → 2일(일) · 1박 2일');
  });

  it('formats a day trip', () => {
    expect(formatDamiTripRange('2027-05-01', 0)).toBe('5월 1일(토) · 당일치기');
  });

  it('names the month again across a year', () => {
    expect(formatDamiTripRange('2027-12-31', 1)).toBe('12월 31일(금) → 1월 1일(토) · 1박 2일');
  });

  it('crosses a month boundary', () => {
    expect(formatDamiTripRange('2027-04-30', 2)).toBe('4월 30일(금) → 5월 2일(일) · 2박 3일');
  });
});

describe('surfaceValues', () => {
  const live: DamiSurfaceValues = {
    tripDate: { startDate: '2027-05-01', nights: 1 },
    companion: 'with_kids',
    travelModes: ['CAR'],
    basket: [{ contentId: '1', title: '장소1', thumbnailUrl: null, desiredStayMinutes: null }],
  };
  const frozen: DamiSurfaceValues = { ...emptyValues, companion: 'with_parents' };

  it('reads live values when active', () => {
    const initial = surface([]).trip;
    expect(surfaceValues({ active: true, live, frozen, initial })).toBe(live);
  });

  it('reads the frozen snapshot when inactive', () => {
    const initial = surface([]).trip;
    expect(surfaceValues({ active: false, live, frozen, initial })).toBe(frozen);
  });

  it('falls back to the server initial values', () => {
    expect(
      surfaceValues({
        active: false,
        live,
        initial: {
          startDate: '2027-05-01',
          nights: 0,
          companion: 'whole_family',
          travelModes: ['TRANSIT'],
        },
      }),
    ).toEqual({
      tripDate: { startDate: '2027-05-01', nights: 0 },
      companion: 'whole_family',
      travelModes: ['TRANSIT'],
      basket: [],
    });
  });

  it('drops the initial date when nights is missing', () => {
    const values = surfaceValues({
      active: false,
      live,
      initial: { startDate: '2027-05-01', nights: null, companion: null, travelModes: [] },
    });
    expect(values.tripDate).toBeNull();
  });
});

describe('surfaceValues의 박 수', () => {
  it('떠나는 날이 없으면 박 수가 있어도 날짜로 보지 않는다', () => {
    const initial = { ...surface([]).trip, nights: 1 };
    expect(surfaceValues({ active: false, live: emptyValues, initial }).tripDate).toBeNull();
  });
});

describe('surface actions', () => {
  it('builds a SET_TRIP_DATE action', () => {
    expect(surfaceDateAction('2027-05-01', 2)).toEqual({
      type: 'SET_TRIP_DATE',
      region: null,
      startDate: '2027-05-01',
      nights: 2,
      companion: null,
      styles: null,
      travelModes: null,
      contentIds: null,
      priority: null,
      stayMinutes: null,
      departTime: null,
    });
  });

  it('builds a SET_COMPANION action with the API value', () => {
    expect(companionTapAction(null, 'with_kids')).toEqual({
      type: 'SET_COMPANION',
      region: null,
      startDate: null,
      nights: null,
      companion: 'WITH_CHILD',
      styles: null,
      travelModes: null,
      contentIds: null,
      priority: null,
      stayMinutes: null,
      departTime: null,
    });
    expect(companionTapAction('with_kids', 'whole_family')?.companion).toBe('WHOLE_FAMILY');
  });

  it('does not clear the chosen companion', () => {
    expect(companionTapAction('with_kids', 'with_kids')).toBeNull();
  });
});

describe('planPreviewLines', () => {
  it('splits date from companion and travel modes', () => {
    expect(
      planPreviewLines({
        ...emptyValues,
        tripDate: { startDate: '2027-05-01', nights: 1 },
        companion: 'with_kids',
        travelModes: ['CAR'],
      }),
    ).toEqual({ date: '5월 1일(토) → 2일(일) · 1박 2일', conditions: '아이와 함께 · 자동차' });
  });

  it('joins several travel modes with a middle dot', () => {
    expect(planPreviewLines({ ...emptyValues, travelModes: ['CAR', 'TRANSIT'] })).toEqual({
      date: '날짜 미정',
      conditions: '자동차·대중교통',
    });
  });

  it('shows only the missing date when nothing is set', () => {
    expect(planPreviewLines(emptyValues)).toEqual({ date: '날짜 미정', conditions: '' });
  });
});

describe('stayLabel', () => {
  it('formats minutes', () => {
    expect(stayLabel(90)).toBe('1시간 30분');
  });

  it('returns null without minutes', () => {
    expect(stayLabel(null)).toBeNull();
  });
});
