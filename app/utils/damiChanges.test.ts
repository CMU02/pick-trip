import { describe, expect, it, vi } from 'vitest';
import type { BasketItem } from '../types/basket';
import type { Content } from '../types/content';
import type { DamiAction } from '../types/dami';
import type { TripDate } from '../types/trip';
import {
  canUndo,
  changeCardRows,
  createDamiChange,
  type DamiChange,
  type DamiSnapshot,
  diffSnapshots,
  isChangeRow,
  mergeDamiChange,
  nextSnapshot,
  reasonsOf,
  sameSnapshot,
  snapshotOf,
  undoneText,
  withoutConditions,
} from './damiChanges';
import { toDurationType } from './tripDate';
import { type Decided, NOTHING_DECIDED } from './tripDecided';

vi.mock('../services/apiClient', () => ({ apiClient: {} }));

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

const day = (month: number, date: number, nights: number, year = 2027): TripDate => ({
  startDate: new Date(year, month - 1, date),
  durationType: toDurationType(nights),
  nights,
});

const row = (
  key: string,
  label: string,
  before: string | null,
  after: string,
  reason: string | null = null,
) => ({ key, label, before, after, reason });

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

describe('diffSnapshots', () => {
  it('nothing changed: no rows', () => {
    expect(diffSnapshots(base(), base())).toEqual([]);
  });

  it('only nights changed: says the start stays', () => {
    expect(
      diffSnapshots(base({ tripDate: day(1, 9, 1) }), base({ tripDate: day(1, 9, 2) })),
    ).toEqual([
      row(
        'tripDate',
        '여행 날짜',
        '1박 2일',
        '2박 3일 · 1월 9–11일',
        '떠나는 날은 1월 9일 그대로예요.',
      ),
    ]);
  });

  it('start changed: shows both dates and claims nothing', () => {
    expect(
      diffSnapshots(base({ tripDate: day(1, 9, 1) }), base({ tripDate: day(1, 30, 2) })),
    ).toEqual([row('tripDate', '여행 날짜', '1박 2일 · 1월 9–10일', '2박 3일 · 1월 30일–2월 1일')]);
  });

  it('shows the year only when the years differ', () => {
    const [date] = diffSnapshots(
      base({ tripDate: day(12, 20, 0, 2026) }),
      base({ tripDate: day(12, 20, 0, 2027) }),
    );
    expect(date.before).toBe('당일치기 · 2026년 12월 20일');
    expect(date.after).toBe('당일치기 · 2027년 12월 20일');
  });

  it('first values have no before and are not change rows', () => {
    const rows = diffSnapshots(
      base({ selectedRegions: [], tripDate: null }),
      base({
        tripDate: day(1, 9, 1),
        companion: 'whole_family',
        stylePrefs: ['less_walking'],
        travelModes: ['CAR'],
        dayStartTimesByDay: { 1: '10:00' },
      }),
    );
    expect(rows).toEqual([
      row('region', '지역', null, '하동'),
      row('tripDate', '여행 날짜', null, '1박 2일 · 1월 9–10일'),
      row('depart:1', '출발', null, '10:00', '첫째 날만 10시에 떠나요.'),
      row('companion', '동행', null, '가족 전체'),
      row('styles', '취향', null, '걷기 적게'),
      row('travelModes', '이동', null, '자동차'),
    ]);
    expect(rows.some(isChangeRow)).toBe(false);
  });

  it('담기만 한 바구니는 처음 정한 것과 같고, 빼면 바뀐 행이다', () => {
    expect(diffSnapshots(base(), base({ basketItems: [item('쌍계사'), item('삼성궁')] }))).toEqual([
      row('basket', '바구니', null, '2곳', '쌍계사 외 1곳을 담았어요.'),
    ]);
    expect(
      diffSnapshots(base({ basketItems: [item('쌍계사'), item('삼성궁')] }), base()),
    ).toMatchObject([{ key: 'basket', before: '2곳', after: '0곳' }]);
  });

  it('priority and stay are always change rows', () => {
    expect(
      diffSnapshots(
        base({ basketItems: [item('최참판댁')] }),
        base({ basketItems: [item('최참판댁', { desiredStayMinutes: 120 })] }),
      ),
    ).toEqual([
      row('stay:최참판댁', '머무는 시간', '기본', '2시간', '최참판댁에서 머무는 시간이에요.'),
    ]);
    expect(
      diffSnapshots(
        base({ basketItems: [item('x', { title: '  ' })] }),
        base({ basketItems: [item('x', { title: '  ', priority: 'must' })] }),
      ),
    ).toEqual([row('place:x', 'x', '가면 좋음', '꼭 가기')]);
  });

  it('priority and stay of one place share a row', () => {
    expect(
      diffSnapshots(
        base({ basketItems: [item('최참판댁')] }),
        base({ basketItems: [item('최참판댁', { priority: 'must', desiredStayMinutes: 120 })] }),
        { 'stay:최참판댁': '오래 있고 싶다고 하셔서요.' },
      ),
    ).toEqual([
      row(
        'place:최참판댁',
        '최참판댁',
        '가면 좋음',
        '꼭 가기 · 2시간',
        '오래 있고 싶다고 하셔서요.',
      ),
    ]);
  });

  it('names what left and what came when the count is the same', () => {
    expect(
      diffSnapshots(
        base({ basketItems: [item('쌍계사'), item('삼성궁')] }),
        base({ basketItems: [item('쌍계사'), item('화개장터')] }),
      ),
    ).toEqual([
      row(
        'basket',
        '바구니',
        '2곳',
        '2곳 (1곳 빼고 1곳 담음)',
        '삼성궁을 빼고 화개장터를 담았어요.',
      ),
    ]);
  });

  it('region change tells what happened to the basket', () => {
    const before = base({ basketItems: [item('a')] });
    const moved = base({ selectedRegions: ['yeongju'] });
    expect(diffSnapshots(before, moved)).toEqual([
      row('region', '지역', '하동', '영주', '하동 바구니는 비웠어요.'),
      row('basket', '바구니', '1곳', '0곳'),
    ]);
    expect(diffSnapshots(before, { ...moved, basketItems: [item('부석사')] })[0].reason).toBe(
      '하동 바구니는 비우고 새로 담았어요.',
    );
    // 비울 것이 없었으면 말하지 않는다.
    expect(diffSnapshots(base(), moved)).toEqual([row('region', '지역', '하동', '영주')]);
  });

  it('a depart time in a one-day trip or beside other days claims nothing', () => {
    const reasonOf = (over: Partial<DamiSnapshot>, times: Record<number, string>) =>
      diffSnapshots(base(over), base({ ...over, dayStartTimesByDay: times }))[0].reason;
    expect(reasonOf({ tripDate: day(1, 9, 1) }, { 1: '10:30' })).toBe(
      '첫째 날만 10시 30분에 떠나요.',
    );
    expect(reasonOf({ tripDate: day(1, 9, 0) }, { 1: '10:00' })).toBeNull();
    expect(reasonOf({ tripDate: null }, { 1: '10:00' })).toBeNull();
    expect(reasonOf({ tripDate: day(1, 9, 1) }, { 1: '10:00', 2: '09:00' })).toBeNull();
  });
});

describe('cleared depart times', () => {
  const times = { 1: '09:00', 2: '08:00' };

  it('are told after the date reason, not as rows', () => {
    const before = base({ tripDate: day(1, 9, 1), dayStartTimesByDay: times });
    expect(diffSnapshots(before, base({ tripDate: day(1, 9, 2) }))).toEqual([
      row(
        'tripDate',
        '여행 날짜',
        '1박 2일',
        '2박 3일 · 1월 9–11일',
        '떠나는 날은 1월 9일 그대로예요. 출발 시각은 다시 정해 주세요.',
      ),
    ]);
    expect(
      diffSnapshots(before, base({ tripDate: day(1, 9, 2) }), { tripDate: '하루 늘렸어요.' })[0]
        .reason,
    ).toBe('하루 늘렸어요. 출발 시각은 다시 정해 주세요.');
  });

  it('move to the region row when the date did not change', () => {
    const rows = diffSnapshots(
      base({ dayStartTimesByDay: times }),
      base({ selectedRegions: ['yeongju'] }),
    );
    expect(rows).toEqual([row('region', '지역', '하동', '영주', '출발 시각은 다시 정해 주세요.')]);
  });

  it('get their own rows when nothing else changed from a value', () => {
    const rows = diffSnapshots(
      base({ tripDate: null, dayStartTimesByDay: { 1: '09:00' } }),
      base({ tripDate: day(1, 9, 1) }),
    );
    expect(rows).toEqual([
      row('tripDate', '여행 날짜', null, '1박 2일 · 1월 9–10일'),
      row('depart:1', '출발', '09:00', '정하지 않음'),
    ]);
  });

  it('a depart time set again in the same turn keeps its row', () => {
    const rows = diffSnapshots(
      base({ tripDate: day(1, 9, 1), dayStartTimesByDay: { 1: '09:00' } }),
      base({ tripDate: day(1, 9, 2), dayStartTimesByDay: { 1: '10:00' } }),
    );
    expect(rows.map((r) => [r.key, r.before, r.after])).toEqual([
      ['tripDate', '1박 2일', '2박 3일 · 1월 9–11일'],
      ['depart:1', '09:00', '10:00'],
    ]);
    expect(rows[0].reason).toBe('떠나는 날은 1월 9일 그대로예요.');
  });

  it('names the days when the first day was set again', () => {
    const reasonFor = (before: Record<number, string>, nights: number) =>
      diffSnapshots(
        base({ tripDate: day(1, 9, 2), dayStartTimesByDay: before }),
        base({ tripDate: day(1, 10, nights), dayStartTimesByDay: { 1: '11:00' } }),
      )[0].reason;
    expect(reasonFor({ 1: '10:00', 2: '09:30' }, 3)).toBe('2일째 출발 시각은 다시 정해 주세요.');
    expect(reasonFor({ 1: '10:00', 2: '09:30', 3: '09:00' }, 3)).toBe(
      '2일째 이후 출발 시각은 다시 정해 주세요.',
    );
    // 줄어든 여행에 없는 날은 다시 정할 수 없다.
    expect(reasonFor({ 1: '10:00', 2: '09:30' }, 0)).toBeNull();
  });
});

describe('reasonsOf', () => {
  it('maps each reason to its row and ignores blanks', () => {
    expect(
      reasonsOf([
        act('SET_TRIP_DATE', { reason: ' 하루 더라고 하셔서요. ' }),
        act('SET_COMPANION', { reason: '' }),
        act('SET_STYLES', { reason: null }),
        act('SET_TRAVEL_MODES'),
        act('ADD_PLACES', { contentIds: ['a'], reason: '담았어요.' }),
        act('REMOVE_PLACE', { contentIds: ['b'], reason: '뺐어요.' }),
        act('SET_PRIORITY', { contentIds: ['a', 'c'], reason: '꼭이라고 하셔서요.' }),
      ]),
    ).toEqual({
      tripDate: '하루 더라고 하셔서요.',
      basket: '담았어요. 뺐어요.',
      'place:a': '꼭이라고 하셔서요.',
      'place:c': '꼭이라고 하셔서요.',
    });
  });

  it('a stay reason still names the place', () => {
    const [stay] = diffSnapshots(
      base({ basketItems: [item('최참판댁')] }),
      base({ basketItems: [item('최참판댁', { desiredStayMinutes: 120 })] }),
      reasonsOf([
        act('SET_STAY_MINUTES', { contentIds: ['최참판댁'], reason: '천천히 보신다고 하셔서요.' }),
      ]),
    );
    expect(stay.reason).toBe('최참판댁에서 머무는 시간이에요. 천천히 보신다고 하셔서요.');
  });
});

describe('createDamiChange / mergeDamiChange', () => {
  const make = (
    before: DamiSnapshot,
    after: DamiSnapshot,
    actions: DamiAction[] = [],
    notes: [string | null, string | null] = [null, null],
  ) => {
    const change = createDamiChange({
      before,
      after,
      actions,
      noteBefore: notes[0],
      noteAfter: notes[1],
    });
    if (!change) throw new Error('바뀐 것이 없다');
    return change;
  };
  const oneNight = base({ tripDate: day(1, 9, 1) });
  const twoNights = base({ tripDate: day(1, 9, 2) });
  const threeNights = base({ tripDate: day(1, 9, 3) });

  it('no difference makes no change', () => {
    expect(
      createDamiChange({
        before: base(),
        after: base(),
        actions: [],
        noteBefore: null,
        noteAfter: null,
      }),
    ).toBeNull();
  });

  it('first before and last after make one card', () => {
    const first = make(
      oneNight,
      twoNights,
      [act('SET_TRIP_DATE', { reason: '하루 더요.' })],
      ['친구들과', '친구들과'],
    );
    const merged = mergeDamiChange(first, make(twoNights, threeNights, [], ['친구들과', null]));
    expect(merged).toMatchObject({
      before: oneNight,
      after: threeNights,
      noteBefore: '친구들과',
      noteAfter: null,
      undo: 'available',
    });
    // 값이 바뀐 행에 앞 이유를 남기지 않는다.
    expect(merged?.rows).toEqual([
      row(
        'tripDate',
        '여행 날짜',
        '1박 2일',
        '3박 4일 · 1월 9–12일',
        '떠나는 날은 1월 9일 그대로예요.',
      ),
      row('companion', '동행', '친구들과', '정하지 않음'),
    ]);
  });

  it('a companion outside the choices is named, not called unset', () => {
    const family = base({ companion: 'whole_family' });
    const friends = make(family, base(), [], [null, '친구들과']);
    expect(friends.rows).toEqual([row('companion', '동행', '가족 전체', '친구들과')]);
    expect(changeCardRows({ ...friends, undo: 'undone' })).toEqual([
      row('companion', '동행', '친구들과', '가족 전체'),
    ]);
    expect(make(base(), family, [], ['친구들과', null]).rows).toEqual([
      row('companion', '동행', '친구들과', '가족 전체'),
    ]);
  });

  it('keeps the reason of a row whose value did not change again', () => {
    const first = make(oneNight, twoNights, [act('SET_TRIP_DATE', { reason: '하루 더요.' })]);
    const withKids = { ...twoNights, companion: 'with_kids' as const };
    const merged = mergeDamiChange(
      first,
      make(twoNights, withKids, [act('SET_COMPANION', { reason: '아이도요.' })]),
    );
    expect(merged?.rows.map((r) => [r.key, r.reason])).toEqual([
      ['tripDate', '하루 더요.'],
      ['companion', '아이도요.'],
    ]);
  });

  it('a place row does not borrow an old stay reason once the stay changed again', () => {
    const stay = (minutes: number | null, priority: BasketItem['priority'] = 'good') =>
      base({ basketItems: [item('a', { desiredStayMinutes: minutes, priority })] });
    const first = make(stay(30), stay(60), [
      act('SET_STAY_MINUTES', { contentIds: ['a'], reason: '오래 머물러요.' }),
    ]);
    const reasonAfter = (next: DamiSnapshot) =>
      mergeDamiChange(first, make(stay(60), next))?.rows.map((r) => [r.key, r.reason]);
    expect(reasonAfter(stay(90, 'must'))).toEqual([['place:a', null]]);
    // 머무는 시간은 그대로면 앞 이유가 아직 맞다.
    expect(reasonAfter(stay(60, 'must'))).toEqual([['place:a', '오래 머물러요.']]);
  });

  it('the spoken companion changed in between: replaces instead of merging', () => {
    const first = make(oneNight, twoNights, [], ['친구들과', '친구들과']);
    const next = make(twoNights, threeNights, [], [null, null]);
    expect(mergeDamiChange(first, next)).toBe(next);
  });

  it('back to where it started: no card', () => {
    expect(mergeDamiChange(make(oneNight, twoNights), make(twoNights, oneNight))).toBeNull();
  });

  it('something changed by hand in between: replaces instead of merging', () => {
    const next = make(
      { ...twoNights, basketItems: [item('손으로')] },
      {
        ...threeNights,
        basketItems: [item('손으로')],
      },
    );
    expect(mergeDamiChange(make(oneNight, twoNights), next)).toBe(next);
  });

  it('an undone card is replaced even when the snapshots line up', () => {
    const undone = { ...make(twoNights, oneNight), undo: 'undone' as const };
    const next = make(oneNight, threeNights);
    expect(mergeDamiChange(undone, next)).toBe(next);
    expect(mergeDamiChange(null, next)).toBe(next);
  });

  it('recomputes whether the merged card can be undone', () => {
    const items = base({ basketItems: [item('a')] });
    const stayed = base({ basketItems: [item('a', { desiredStayMinutes: 60 })] });
    const merged = mergeDamiChange(
      make(items, stayed),
      make(stayed, { ...stayed, companion: 'with_kids' }),
    );
    expect(merged?.undo).toBe('stayLimit');
  });
});

describe('이 대화에서 정하지 않은 값의 카드', () => {
  const all: Decided = { region: true, tripDate: true, companion: true, departTime: true };
  const card = (
    before: DamiSnapshot,
    after: DamiSnapshot,
    decidedBefore: Decided,
    decidedAfter: Decided,
    actions: DamiAction[] = [],
  ) =>
    createDamiChange({
      before,
      after,
      actions,
      noteBefore: null,
      noteAfter: null,
      decidedBefore,
      decidedAfter,
    });
  const rowsOf = (change: DamiChange | null) => (change ? changeCardRows(change) : []);
  const hadong = base({ basketItems: [item('a'), item('b'), item('c')] });
  const yeongju = base({ selectedRegions: ['yeongju'] });

  it('지난 여행의 지역을 옮긴 것은 카드로 알리지 않는다', () => {
    const moved = card(hadong, yeongju, NOTHING_DECIDED, { ...NOTHING_DECIDED, region: true });
    expect(rowsOf(moved)).toEqual([]);
    // 되돌리기에 쓸 값은 원래대로 둔다.
    expect(moved?.before).toEqual(hadong);

    expect(rowsOf(card(hadong, yeongju, all, all))[0]).toEqual(
      row('region', '지역', '하동', '영주', '하동 바구니는 비웠어요.'),
    );
  });

  it('처음 정한 날짜에는 지난 값도 이유도 쓰지 않는다', () => {
    const before = base({ tripDate: day(1, 9, 1), companion: 'with_kids' });
    const after = base({ tripDate: day(1, 9, 2), companion: 'with_parents' });
    const decided = { ...NOTHING_DECIDED, region: true, companion: true };
    const reasons = [
      act('SET_TRIP_DATE', { reason: '하루 늘렸어요.' }),
      act('SET_COMPANION', { reason: '부모님이라고 하셔서요.' }),
    ];
    const expected = (reason: string | null) => [
      row('tripDate', '여행 날짜', null, '2박 3일 · 1월 9–11일'),
      row('companion', '동행', '아이와 함께', '부모님과 함께', reason),
    ];
    const next = { ...decided, tripDate: true };
    expect(rowsOf(card(before, after, decided, next, reasons))).toEqual(
      expected('부모님이라고 하셔서요.'),
    );
    expect(rowsOf(card(before, after, decided, next))).toEqual(expected(null));
  });

  it('머무는 시간에는 장소 이름을 남긴다', () => {
    const before = base({ basketItems: [item('최참판댁')] });
    const after = base({ basketItems: [item('최참판댁', { desiredStayMinutes: 120 })] });
    expect(rowsOf(card(before, after, NOTHING_DECIDED, NOTHING_DECIDED))).toEqual([
      row('stay:최참판댁', '머무는 시간', '기본', '2시간', '최참판댁에서 머무는 시간이에요.'),
    ]);
  });

  it('바뀐 것이 없으면 남아 있는 지난 값을 새로 정한 것처럼 적지 않는다', () => {
    const last = base({ ...hadong, tripDate: day(1, 9, 1), companion: 'with_kids' });
    expect(card(last, last, NOTHING_DECIDED, NOTHING_DECIDED)).toBeNull();
    // 한 곳을 뺀 카드에도 지난 날짜와 동행은 나오지 않는다.
    const removed = { ...last, basketItems: last.basketItems.slice(1) };
    expect(rowsOf(card(last, removed, NOTHING_DECIDED, NOTHING_DECIDED))).toMatchObject([
      { key: 'basket', before: '3곳', after: '2곳' },
    ]);
  });

  it('담기만 하면 카드가 없고, 빼고 담으면 있다', () => {
    const added = base({ basketItems: [...hadong.basketItems, item('d')] });
    expect(rowsOf(card(hadong, added, all, all))).toEqual([]);
    const swapped = base({ basketItems: [item('a'), item('b'), item('d')] });
    expect(rowsOf(card(hadong, swapped, all, all))).toMatchObject([
      { key: 'basket', before: '3곳', after: '3곳 (1곳 빼고 1곳 담음)' },
    ]);
  });

  it('되돌린 카드도 정하지 않은 지난 값을 쓰지 않는다', () => {
    const before = base({
      ...hadong,
      tripDate: day(1, 9, 1),
      companion: 'with_kids',
    });
    const after = base({
      basketItems: hadong.basketItems.slice(1),
      tripDate: day(1, 9, 2),
      companion: 'with_kids',
    });
    const undone = card(before, after, NOTHING_DECIDED, { ...NOTHING_DECIDED, tripDate: true });
    if (!undone) throw new Error('카드가 없다');
    expect(changeCardRows({ ...undone, undo: 'undone' })).toEqual([
      row('tripDate', '여행 날짜', '2박 3일 · 1월 9–11일', '정하지 않음'),
      row('basket', '바구니', '2곳', '3곳'),
    ]);
  });

  it('합친 카드는 첫 카드의 정한 값을 이전으로 쓴다', () => {
    const one = base({ tripDate: day(1, 9, 1) });
    const two = base({ tripDate: day(1, 9, 2) });
    const three = base({ tripDate: day(1, 9, 3) });
    const dated = { ...NOTHING_DECIDED, tripDate: true };
    const first = card(one, two, NOTHING_DECIDED, dated);
    const second = card(two, three, dated, all);
    if (!second) throw new Error('카드가 없다');
    const merged = mergeDamiChange(first, second);
    expect(merged).toMatchObject({ decidedBefore: NOTHING_DECIDED, decidedAfter: all });
    expect(rowsOf(merged)).toEqual([]);
  });
});

describe('changeCardRows', () => {
  const cardOf = (before: DamiSnapshot, after: DamiSnapshot, undo: DamiChange['undo']) =>
    changeCardRows({ rows: diffSnapshots(before, after), before, after, undo });

  it('only first values: no card', () => {
    expect(cardOf(base(), base({ companion: 'with_kids' }), 'available')).toEqual([]);
  });

  it('one real change brings the first values along', () => {
    const rows = cardOf(
      base({ tripDate: day(1, 9, 1) }),
      base({ tripDate: day(1, 9, 2), companion: 'with_kids' }),
      'available',
    );
    expect(rows.map((r) => [r.key, r.before === null])).toEqual([
      ['tripDate', false],
      ['companion', true],
    ]);
  });

  it('an undone card reads backwards without reasons', () => {
    const before = base({ tripDate: day(1, 9, 1), dayStartTimesByDay: { 1: '09:00' } });
    const after = base({ tripDate: day(1, 9, 2), companion: 'with_kids' });
    expect(cardOf(before, after, 'undone')).toEqual([
      row('tripDate', '여행 날짜', '2박 3일', '1박 2일 · 1월 9–10일'),
      row('depart:1', '출발', null, '09:00'),
      row('companion', '동행', '아이와 함께', '정하지 않음'),
    ]);
  });

  it('undoneText names the nights only when the date was the one change', () => {
    const before = base({ tripDate: day(1, 9, 1) });
    const after = base({ tripDate: day(1, 9, 2) });
    expect(undoneText({ before, after })).toBe('원래대로 1박 2일로 돌려놨어요.');
    expect(undoneText({ before, after: { ...after, companion: 'with_kids' } })).toBe(
      '원래대로 돌려놨어요.',
    );
  });
});

describe('withoutConditions', () => {
  it('drops the region or the date and keeps the basket', () => {
    const s = base({ basketItems: [item('a')], dayStartTimesByDay: { 1: '09:00' } });
    expect(withoutConditions(s, [act('SET_REGION')])).toEqual({ ...s, selectedRegions: [] });
    expect(withoutConditions(s, [act('SET_TRIP_DATE')])).toEqual({
      ...s,
      tripDate: null,
      dayStartTimesByDay: {},
    });
  });

  it('returns null when nothing is dropped', () => {
    expect(
      withoutConditions(base(), [act('SET_REGION', { region: 'YEONGJU' }), act('SET_COMPANION')]),
    ).toBeNull();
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
