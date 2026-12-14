import { describe, expect, it } from 'vitest';
import type { BasketItem } from '../types/basket';
import type { Content } from '../types/content';
import type { TripDate } from '../types/trip';
import {
  canUndo,
  type DamiSnapshot,
  diffSnapshots,
  nextSnapshot,
  sameSnapshot,
  snapshotOf,
} from './damiChanges';

const item = (id: string, over: Partial<BasketItem> = {}): BasketItem => ({
  itemId: id,
  contentId: id,
  title: id,
  thumbnailUrl: null,
  priority: 'good',
  desiredStayMinutes: null,
  ...over,
});

const base = (over: Partial<DamiSnapshot> = {}): DamiSnapshot => ({
  selectedRegions: ['hadong'],
  tripDate: { startDate: new Date(2026, 11, 20), durationType: '1night', nights: 1 },
  dayStartTimesByDay: {},
  companion: null,
  stylePrefs: [],
  travelModes: [],
  startContentId: null,
  basketItems: [],
  ...over,
});

describe('nextSnapshot', () => {
  it('next_tripDateThenDepartTime', () => {
    const s = base({ dayStartTimesByDay: { 1: '09:00', 2: '08:00' } });
    const a = nextSnapshot(s, { kind: 'tripDate', startDate: new Date(2026, 11, 20), nights: 2 });
    const b = nextSnapshot(a, { kind: 'departTime', time: '10:00' });
    expect(b.dayStartTimesByDay).toEqual({ 1: '10:00' });
    expect(b.tripDate?.durationType).toBe('2night');
    expect(s.dayStartTimesByDay).toEqual({ 1: '09:00', 2: '08:00' });
  });

  it('next_regionClearsBasketTimesAndStart', () => {
    const s = base({
      basketItems: [item('a')],
      dayStartTimesByDay: { 1: '09:00' },
      startContentId: 'a',
    });
    const n = nextSnapshot(s, { kind: 'region', regionId: 'yeongju' });
    expect(n.selectedRegions).toEqual(['yeongju']);
    expect(n.basketItems).toEqual([]);
    expect(n.dayStartTimesByDay).toEqual({});
    expect(n.startContentId).toBeNull();
  });

  it('next_removeStartPlace_clearsStart', () => {
    const s = base({ basketItems: [item('a'), item('b')], startContentId: 'a' });
    const n = nextSnapshot(s, { kind: 'removePlaces', contentIds: ['a'] });
    expect(n.basketItems.map((i) => i.contentId)).toEqual(['b']);
    expect(n.startContentId).toBeNull();
  });

  it('next_addPlaces_skipsExisting', () => {
    const s = base({ basketItems: [item('a')] });
    const added = [
      { id: 'a', name: 'A', imageUrl: null },
      { id: 'c', name: 'C', imageUrl: 'u' },
    ] as unknown as Content[];
    const n = nextSnapshot(s, { kind: 'addPlaces', contentIds: ['a', 'c'] }, added);
    expect(n.basketItems.map((i) => i.contentId)).toEqual(['a', 'c']);
    expect(n.basketItems[1]).toMatchObject({
      title: 'C',
      priority: 'good',
      desiredStayMinutes: null,
    });
  });

  it('next_priorityAndStay_onlyTargets', () => {
    const s = base({ basketItems: [item('a'), item('b')] });
    const p = nextSnapshot(s, { kind: 'priority', contentIds: ['a'], priority: 'must' });
    const t = nextSnapshot(p, { kind: 'stayMinutes', contentIds: ['b'], minutes: 90 });
    expect(t.basketItems.map((i) => [i.priority, i.desiredStayMinutes])).toEqual([
      ['must', null],
      ['good', 90],
    ]);
  });
});

describe('diffSnapshots', () => {
  it('diff_rows', () => {
    const before = base({ basketItems: [item('최참판댁')] });
    const after = nextSnapshot(
      nextSnapshot(
        nextSnapshot(before, { kind: 'tripDate', startDate: new Date(2026, 11, 20), nights: 2 }),
        { kind: 'departTime', time: '10:00' },
      ),
      { kind: 'stayMinutes', contentIds: ['최참판댁'], minutes: 120 },
    );
    expect(diffSnapshots(before, after)).toEqual([
      { label: '여행 날짜', before: '12월 20일 출발 · 1박 2일', after: '12월 20일 출발 · 2박 3일' },
      { label: '첫째 날 출발', before: '정하지 않음', after: '10:00' },
      { label: '최참판댁 머무는 시간', before: '기본', after: '2시간' },
    ]);
    expect(diffSnapshots(before, before)).toEqual([]);
  });

  it('diff_laterDayTimesCleared', () => {
    const rows = diffSnapshots(
      base({ dayStartTimesByDay: { 2: '08:00' } }),
      base({ dayStartTimesByDay: {} }),
    );
    expect(rows).toEqual([{ label: '2일째 출발', before: '08:00', after: '정하지 않음' }]);
  });

  it('diff_dateYearShownWhenYearsDiffer', () => {
    const after = base({
      tripDate: { startDate: new Date(2027, 11, 20), durationType: '1night', nights: 1 },
    });
    const [row] = diffSnapshots(base(), after);
    expect(row.before).toBe('2026년 12월 20일 출발 · 1박 2일');
    expect(row.after).toBe('2027년 12월 20일 출발 · 1박 2일');
  });

  it('diff_titleFallsBackToContentId', () => {
    const rows = diffSnapshots(
      base({ basketItems: [item('x', { title: null })] }),
      base({ basketItems: [item('x', { title: null, priority: 'must' })] }),
    );
    expect(rows).toEqual([{ label: 'x 우선순위', before: '가면 좋음', after: '꼭 가기' }]);
  });

  it('diff_basketMembership', () => {
    const rows = diffSnapshots(
      base({ basketItems: [item('a'), item('b')] }),
      base({ basketItems: [item('a'), item('b'), item('c', { priority: 'must' })] }),
    );
    expect(rows).toEqual([{ label: '바구니', before: '2곳', after: '3곳' }]);
  });

  it('diff_basketSwapSameCount_showsDetail', () => {
    const rows = diffSnapshots(
      base({ basketItems: [item('a'), item('b')] }),
      base({ basketItems: [item('a'), item('c')] }),
    );
    expect(rows).toEqual([{ label: '바구니', before: '2곳', after: '2곳 (1곳 빼고 1곳 담음)' }]);
  });

  it('diff_blankTitleFallsBackToContentId', () => {
    const rows = diffSnapshots(
      base({ basketItems: [item('x', { title: '  ' })] }),
      base({ basketItems: [item('x', { title: '  ', priority: 'must' })] }),
    );
    expect(rows[0].label).toBe('x 우선순위');
  });

  it('diff_regionCompanionStylesModes', () => {
    const rows = diffSnapshots(
      base(),
      base({
        selectedRegions: ['yeongju'],
        companion: 'with_kids',
        stylePrefs: ['less_walking'],
        travelModes: ['CAR'],
      }),
    );
    expect(rows).toEqual([
      { label: '지역', before: '하동', after: '영주' },
      { label: '동행', before: '정하지 않음', after: '아이와 함께' },
      { label: '스타일', before: '정하지 않음', after: '걷기 적게' },
      { label: '이동수단', before: '정하지 않음', after: '자동차' },
    ]);
  });
});

describe('canUndo / sameSnapshot', () => {
  it('canUndo_stayFromNull_false', () => {
    const b = base({ basketItems: [item('a')] });
    expect(
      canUndo(b, nextSnapshot(b, { kind: 'stayMinutes', contentIds: ['a'], minutes: 60 })),
    ).toBe(false);
  });

  it('canUndo_stayFromValue_true', () => {
    const b = base({ basketItems: [item('a', { desiredStayMinutes: 30 })] });
    expect(
      canUndo(b, nextSnapshot(b, { kind: 'stayMinutes', contentIds: ['a'], minutes: 60 })),
    ).toBe(true);
  });

  it('canUndo_addOrRemoveWithNullStayItems_true', () => {
    const b = base({ basketItems: [item('a'), item('b')] });
    expect(canUndo(b, nextSnapshot(b, { kind: 'removePlaces', contentIds: ['a'] }))).toBe(true);
    expect(
      canUndo(b, nextSnapshot(b, { kind: 'priority', contentIds: ['a'], priority: 'must' })),
    ).toBe(true);
  });

  it('sameSnapshot_ignoresKeyOrder', () => {
    const a = base({ dayStartTimesByDay: { 1: '09:00', 2: '08:00' } });
    const b = base({ dayStartTimesByDay: { 2: '08:00', 1: '09:00' } });
    expect(sameSnapshot(a, b)).toBe(true);
    expect(sameSnapshot(a, snapshotOf(a))).toBe(true);
    expect(sameSnapshot(a, { ...a, startContentId: 'x' })).toBe(false);
    expect(
      sameSnapshot(a, {
        ...a,
        tripDate: { ...(a.tripDate as TripDate), startDate: new Date(2026, 11, 21) },
      }),
    ).toBe(false);
  });

  it('sameSnapshot_regionOrderMatters', () => {
    const a = base({ selectedRegions: ['hadong', 'yeongju'] });
    expect(sameSnapshot(a, base({ selectedRegions: ['yeongju', 'hadong'] }))).toBe(false);
  });

  it('next_addPlaces_dedupesWithinAdded', () => {
    const c = { id: 'c', name: 'C', imageUrl: null } as unknown as Content;
    const n = nextSnapshot(base(), { kind: 'addPlaces', contentIds: ['c'] }, [c, c]);
    expect(n.basketItems).toHaveLength(1);
  });

  it('snapshotOf_copiesItems', () => {
    const a = base({ basketItems: [item('a')] });
    const c = snapshotOf(a);
    c.basketItems[0].priority = 'must';
    expect(a.basketItems[0].priority).toBe('good');
  });
});
