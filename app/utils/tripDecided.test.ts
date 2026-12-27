import { describe, expect, it, vi } from 'vitest';
import type { BasketItem } from '../types/basket';
import type { DamiAction } from '../types/dami';
import { type DamiSnapshot, diffSnapshots } from './damiChanges';
import {
  cardBefore,
  type Decided,
  decidedAfter,
  decidedOnly,
  NOTHING_DECIDED,
  visibleTrip,
} from './tripDecided';

vi.mock('../services/apiClient', () => ({ apiClient: {} }));

const ALL: Decided = { region: true, tripDate: true, companion: true, departTime: true };

const item = (id: string): BasketItem => ({
  itemId: id,
  contentId: id,
  title: id,
  thumbnailUrl: null,
  priority: 'good',
  desiredStayMinutes: null,
});

// 지난 여행에서 남은 값
const last = (over: Partial<DamiSnapshot> = {}): DamiSnapshot => ({
  selectedRegions: ['hadong'],
  tripDate: { startDate: new Date(2027, 0, 11), durationType: '1night', nights: 1 },
  dayStartTimesByDay: { 1: '10:00' },
  companion: 'with_kids',
  stylePrefs: ['less_walking'],
  travelModes: ['CAR'],
  startContentId: null,
  basketItems: [],
  ...over,
});

const act = (type: DamiAction['type'], fields: Partial<DamiAction> = {}): DamiAction => ({
  type,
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
  ...fields,
});

describe('visibleTrip', () => {
  it('정하지 않은 값은 비우고 취향과 이동수단은 남긴다', () => {
    const trip = last();
    expect(visibleTrip(trip, NOTHING_DECIDED)).toEqual({
      ...trip,
      selectedRegions: [],
      tripDate: null,
      companion: null,
      dayStartTimesByDay: {},
    });
    expect(trip).toEqual(last());
  });

  it('바구니가 있으면 지역은 남긴다', () => {
    const seen = visibleTrip(last({ basketItems: [item('a')] }), NOTHING_DECIDED);
    expect(seen).toMatchObject({ selectedRegions: ['hadong'], tripDate: null, companion: null });
    expect(seen.basketItems).toHaveLength(1);
  });

  it('사용자가 뺀 지역은 바구니가 있어도 비어 있다', () => {
    const trip = last({ selectedRegions: [], basketItems: [item('a')] });
    expect(visibleTrip(trip, NOTHING_DECIDED).selectedRegions).toEqual([]);
  });

  it('정한 값은 그대로 보인다', () => {
    expect(visibleTrip(last(), ALL)).toEqual(last());
    expect(visibleTrip(last(), { ...NOTHING_DECIDED, tripDate: true })).toMatchObject({
      selectedRegions: [],
      tripDate: { nights: 1 },
      companion: null,
      dayStartTimesByDay: {},
    });
  });
});

describe('cardBefore', () => {
  const basket = ['a', 'b', 'c'].map(item);

  it('정하지 않은 지역을 옮기면 앞 지역도 바구니도 없던 것으로 본다', () => {
    const before = last({ basketItems: basket });
    const after = last({ selectedRegions: ['yeongju'], dayStartTimesByDay: {} });
    const seen = cardBefore(before, after, NOTHING_DECIDED, { ...NOTHING_DECIDED, region: true });
    expect(seen).toMatchObject({ selectedRegions: [], basketItems: [] });
    const rows = diffSnapshots(seen, decidedOnly(after, { ...NOTHING_DECIDED, region: true }));
    expect(rows).toMatchObject([{ key: 'region', before: null, after: '영주' }]);
  });

  it('지역이 그대로면 바구니는 남긴다', () => {
    const before = last({ basketItems: basket });
    const after = last({ basketItems: basket.slice(1) });
    for (const region of [true, false]) {
      const decided = { ...NOTHING_DECIDED, region };
      const seen = cardBefore(before, after, NOTHING_DECIDED, decided);
      expect(seen.basketItems).toEqual(basket);
      // 바꾸지 않은 지역은 카드에 없다.
      const rows = diffSnapshots(seen, decidedOnly(after, decided));
      expect(rows.map(({ key }) => key)).toEqual(['basket']);
    }
  });

  it('정한 지역을 옮기면 앞 지역과 바구니를 남긴다', () => {
    const before = last({ basketItems: basket });
    const after = last({ selectedRegions: ['yeongju'] });
    expect(cardBefore(before, after, ALL, ALL)).toEqual(before);
  });
});

describe('decidedAfter', () => {
  const date = act('SET_TRIP_DATE', { startDate: '2027-01-11', nights: 1 });

  it('값이 전과 같아도 정한 것이다', () => {
    const region = act('SET_REGION', { region: 'HADONG' });
    expect(decidedAfter(NOTHING_DECIDED, [region], last())).toMatchObject({ region: true });
    expect(decidedAfter(NOTHING_DECIDED, [date], last())).toMatchObject({ tripDate: true });
    const kids = act('SET_COMPANION', { companion: 'WITH_CHILD' });
    expect(decidedAfter(NOTHING_DECIDED, [kids], last())).toMatchObject({ companion: true });
    const add = act('ADD_PLACES', { contentIds: ['a'] });
    expect(decidedAfter(NOTHING_DECIDED, [add], last({ basketItems: [item('a')] }))).toMatchObject({
      region: true,
    });
    expect(NOTHING_DECIDED).toEqual({
      region: false,
      tripDate: false,
      companion: false,
      departTime: false,
    });
  });

  it('뺀 값은 정하지 않은 것이 된다', () => {
    const noDate = last({ tripDate: null, dayStartTimesByDay: {} });
    expect(decidedAfter(ALL, [act('SET_TRIP_DATE')], noDate)).toEqual({
      ...ALL,
      tripDate: false,
      departTime: false,
    });
    expect(decidedAfter(ALL, [act('SET_COMPANION')], last({ companion: null }))).toEqual({
      ...ALL,
      companion: false,
    });
    expect(decidedAfter(ALL, [act('SET_REGION')], last({ selectedRegions: [] }))).toMatchObject({
      region: false,
    });
  });

  it('지역이나 날짜가 바뀌어 비워진 출발 시각은 정하지 않은 것이 된다', () => {
    const cleared = last({ dayStartTimesByDay: {} });
    expect(decidedAfter(ALL, [date], cleared).departTime).toBe(false);
    const region = act('SET_REGION', { region: 'HADONG' });
    expect(decidedAfter(ALL, [region], cleared).departTime).toBe(false);
    // 같은 답에서 출발 시각도 정했다.
    const depart = act('SET_DEPART_TIME', { departTime: '10:00' });
    expect(decidedAfter(NOTHING_DECIDED, [date, depart], last()).departTime).toBe(true);
  });

  it('같은 날짜를 다시 정해 남아 있는 출발 시각은 그대로 둔다', () => {
    expect(decidedAfter(ALL, [date], last()).departTime).toBe(true);
    // 지난 여행의 출발 시각까지 정한 것이 되지는 않는다.
    expect(decidedAfter(NOTHING_DECIDED, [date], last()).departTime).toBe(false);
  });

  it('적용되지 않은 action은 바꾸지 않는다', () => {
    const ignored = [
      act('SET_REGION', { region: 'SEOUL' }),
      act('SET_TRIP_DATE', { startDate: '2027-01-11' }),
      act('SET_COMPANION', { companion: 'FRIENDS' }),
      act('SET_DEPART_TIME', { departTime: '03:00' }),
      act('ADD_PLACES', { contentIds: ['z'] }),
      act('SET_STYLES', { styles: ['LESS_WALKING'] }),
    ];
    expect(decidedAfter(NOTHING_DECIDED, ignored, last())).toEqual(NOTHING_DECIDED);
    expect(decidedAfter(ALL, ignored, last())).toEqual(ALL);
  });
});
