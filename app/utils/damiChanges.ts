import { COMPANIONS, STYLE_OPTIONS } from '../constants/companions';
import { REGIONS } from '../constants/regions';
import { toBasketItem } from '../hooks/useBasket';
import type { BasketItem } from '../types/basket';
import type { CompanionType, StylePreference } from '../types/companion';
import type { Content } from '../types/content';
import type { DamiAction, DamiStep } from '../types/dami';
import type { TravelMode } from '../types/itinerary';
import { PRIORITY_LABELS } from '../types/priority';
import type { TripDate } from '../types/trip';
import { formatNights, formatTripDays } from './damiConditions';
import { withEulReul } from './josa';
import { formatMinutesDuration, toDurationType } from './tripDate';
import { cardBefore, type Decided, decidedOnly } from './tripDecided';

export interface DamiSnapshot {
  selectedRegions: string[];
  tripDate: TripDate | null;
  dayStartTimesByDay: Record<number, string>;
  companion: CompanionType | null;
  stylePrefs: StylePreference[];
  travelModes: TravelMode[];
  startContentId: string | null;
  basketItems: BasketItem[];
}

export interface DamiChangeRow {
  // 합칠 때 같은 행을 찾는 이름. 장소마다 다른 행은 뒤에 contentId가 붙는다.
  key: string;
  label: string;
  // null이면 비어 있다가 처음 정한 값
  before: string | null;
  after: string;
  reason: string | null;
}

export type DamiReasons = Record<string, string>;

// 한 답이 바꾼 여행 상태. undo: available 되돌릴 수 있음, stayLimit 머무는 시간 제약으로 불가,
// undone 되돌림, changed 그 뒤로 상태가 바뀌어 거절, failed 복원 실패,
// expired 저장했다가 다시 연 대화라 되돌리지 않음.
export interface DamiChange {
  rows: DamiChangeRow[];
  // 담이가 준 이유(행 key별). 같은 답에서 또 바뀌어 카드를 합칠 때 다시 쓴다.
  reasons: DamiReasons;
  // 되돌리기에 쓰는 원래 값. 카드에는 정한 값만 남겨 그린다(cardView).
  before: DamiSnapshot;
  after: DamiSnapshot;
  // 앞뒤로 이 대화에서 정한 값. 이 기록이 없는 예전 카드는 원래 값을 그대로 그린다.
  decidedBefore?: Decided;
  decidedAfter?: Decided;
  // 고를 말에 없는 동행. 여행 상태 밖의 값이라 따로 둔다.
  noteBefore: string | null;
  noteAfter: string | null;
  undo: 'available' | 'stayLimit' | 'undone' | 'changed' | 'failed' | 'expired';
}

export const isChangeRow = (row: DamiChangeRow) => row.before !== null;

const NONE = '정하지 않음';
const MODE_LABELS: Record<string, string> = Object.fromEntries([
  ['CAR', '자동차'],
  ['TRANSIT', '대중교통'],
]);

export function snapshotOf(app: DamiSnapshot): DamiSnapshot {
  return {
    selectedRegions: [...app.selectedRegions],
    tripDate: app.tripDate
      ? { ...app.tripDate, startDate: new Date(app.tripDate.startDate) }
      : null,
    dayStartTimesByDay: { ...app.dayStartTimesByDay },
    companion: app.companion,
    stylePrefs: [...app.stylePrefs],
    travelModes: [...app.travelModes],
    startContentId: app.startContentId,
    basketItems: app.basketItems.map((item) => ({ ...item })),
  };
}

export function nextSnapshot(s: DamiSnapshot, step: DamiStep, added: Content[] = []): DamiSnapshot {
  const next = snapshotOf(s);
  switch (step.kind) {
    case 'region':
      return {
        ...next,
        selectedRegions: [step.regionId],
        basketItems: [],
        dayStartTimesByDay: {},
        startContentId: null,
      };
    case 'tripDate':
      return {
        ...next,
        tripDate: {
          startDate: new Date(step.startDate),
          durationType: toDurationType(step.nights),
          nights: step.nights,
        },
        dayStartTimesByDay: {},
      };
    case 'departTime':
      return { ...next, dayStartTimesByDay: { ...next.dayStartTimesByDay, 1: step.time } };
    case 'companion':
      return { ...next, companion: step.companion };
    case 'styles':
      return { ...next, stylePrefs: [...step.styles] };
    case 'travelModes':
      return { ...next, travelModes: [...step.modes] };
    case 'addPlaces': {
      const have = new Set(next.basketItems.map((i) => i.contentId));
      const fresh: BasketItem[] = [];
      for (const c of added) {
        if (have.has(c.id)) continue;
        have.add(c.id);
        fresh.push(toBasketItem(c, 'good'));
      }
      return { ...next, basketItems: [...next.basketItems, ...fresh] };
    }
    case 'removePlaces': {
      const gone = new Set(step.contentIds);
      return {
        ...next,
        basketItems: next.basketItems.filter((i) => !gone.has(i.contentId)),
        startContentId:
          next.startContentId && gone.has(next.startContentId) ? null : next.startContentId,
      };
    }
    case 'priority':
      return {
        ...next,
        basketItems: next.basketItems.map((i) =>
          step.contentIds.includes(i.contentId) ? { ...i, priority: step.priority } : i,
        ),
      };
    case 'stayMinutes':
      return {
        ...next,
        basketItems: next.basketItems.map((i) =>
          step.contentIds.includes(i.contentId) ? { ...i, desiredStayMinutes: step.minutes } : i,
        ),
      };
  }
}

// 조건 칩에서 지역·날짜를 뺀 상태. 뺄 것이 없으면 null이다. 지역만 빼도 담은 곳은 남긴다.
export function withoutConditions(s: DamiSnapshot, actions: DamiAction[]): DamiSnapshot | null {
  const region = actions.some((a) => a.type === 'SET_REGION' && a.region === null);
  const date = actions.some((a) => a.type === 'SET_TRIP_DATE' && a.startDate === null);
  if (!region && !date) return null;
  const next = snapshotOf(s);
  return {
    ...next,
    ...(region ? { selectedRegions: [] } : null),
    ...(date ? { tripDate: null, dayStartTimesByDay: {} } : null),
  };
}

function sortedKey(values: string[]): string {
  return [...values].sort((a, b) => a.localeCompare(b)).join('\u0000');
}

function sameTripDate(a: TripDate | null, b: TripDate | null): boolean {
  if (!a || !b) return a === b;
  return a.startDate.getTime() === b.startDate.getTime() && a.nights === b.nights;
}

function sameDayTimes(a: Record<number, string>, b: Record<number, string>): boolean {
  const ka = Object.keys(a);
  return ka.length === Object.keys(b).length && ka.every((k) => a[Number(k)] === b[Number(k)]);
}

function sameItem(a: BasketItem, b: BasketItem): boolean {
  return (
    a.itemId === b.itemId &&
    a.contentId === b.contentId &&
    a.title === b.title &&
    a.thumbnailUrl === b.thumbnailUrl &&
    a.priority === b.priority &&
    a.desiredStayMinutes === b.desiredStayMinutes
  );
}

export function sameSnapshot(a: DamiSnapshot, b: DamiSnapshot): boolean {
  return (
    // 첫 지역이 여행 지역이라 순서도 상태의 일부다.
    a.selectedRegions.join('\u0000') === b.selectedRegions.join('\u0000') &&
    sameTripDate(a.tripDate, b.tripDate) &&
    sameDayTimes(a.dayStartTimesByDay, b.dayStartTimesByDay) &&
    a.companion === b.companion &&
    sortedKey(a.stylePrefs) === sortedKey(b.stylePrefs) &&
    sortedKey(a.travelModes) === sortedKey(b.travelModes) &&
    a.startContentId === b.startContentId &&
    a.basketItems.length === b.basketItems.length &&
    a.basketItems.every((item, i) => sameItem(item, b.basketItems[i]))
  );
}

// 머무는 시간은 한번 지정하면 서버에서 null로 되돌릴 수 없어(BasketItem 주석), null이던
// 항목에 값이 생겼으면 되돌릴 수 없다.
export function canUndo(before: DamiSnapshot, after: DamiSnapshot): boolean {
  return !before.basketItems.some((b) => {
    if (b.desiredStayMinutes !== null) return false;
    const a = after.basketItems.find((i) => i.contentId === b.contentId);
    return !!a && a.desiredStayMinutes !== null;
  });
}

function labelsOf(values: string[], names: Record<string, string>): string | null {
  return values.length === 0 ? null : values.map((v) => names[v] ?? v).join(', ');
}

const toNames = (list: { id: string; name?: string; label?: string }[]) =>
  Object.fromEntries(list.map((x) => [x.id, (x.name ?? x.label) as string]));
const REGION_NAMES = toNames(REGIONS);
const COMPANION_NAMES = toNames(COMPANIONS);
const STYLE_NAMES = toNames(STYLE_OPTIONS);

const itemName = (item: BasketItem) => item.title?.trim() || item.contentId;

const sameRegions = (a: DamiSnapshot, b: DamiSnapshot) =>
  // sameSnapshot과 같이 순서를 본다. 첫 지역이 여행 지역이다.
  a.selectedRegions.join('\u0000') === b.selectedRegions.join('\u0000');

const sameStart = (a: TripDate | null, b: TripDate | null) =>
  !!a && !!b && a.startDate.getTime() === b.startDate.getTime();

// 떠나는 날이 그대로면 바뀐 박 수만 앞에 두고, 날짜는 "이후"에만 적는다.
function dateValues(before: TripDate | null, after: TripDate | null) {
  const withYear =
    !!before && !!after && before.startDate.getFullYear() !== after.startDate.getFullYear();
  const full = (t: TripDate | null) =>
    t &&
    `${formatNights(t.nights)} · ${withYear ? `${t.startDate.getFullYear()}년 ` : ''}${formatTripDays(t.startDate, t.nights)}`;
  return {
    before: before && sameStart(before, after) ? formatNights(before.nights) : full(before),
    after: full(after),
  };
}

type CardState = Pick<DamiChange, 'before' | 'after' | 'decidedBefore' | 'decidedAfter'>;

// 카드에 그릴 앞뒤 상태. 정하지 않고 남아 있는 지난 여행의 값은 어느 쪽에도 쓰지 않는다.
function cardView({ before, after, decidedBefore, decidedAfter }: CardState) {
  return {
    before: decidedBefore
      ? cardBefore(before, after, decidedBefore, decidedAfter ?? decidedBefore)
      : before,
    after: decidedAfter ? decidedOnly(after, decidedAfter) : after,
  };
}

type ValueRow = Omit<DamiChangeRow, 'reason'>;

// 고를 말에 없는 동행("친구들과")의 앞뒤 값. 여행 상태 밖에 있어 따로 받는다.
type NoteChange = Partial<Pick<DamiChange, 'noteBefore' | 'noteAfter'>>;

const reversed = ({ noteBefore, noteAfter }: NoteChange): NoteChange => ({
  noteBefore: noteAfter,
  noteAfter: noteBefore,
});

const companionName = (companion: CompanionType | null, note: string | null | undefined) =>
  companion ? (COMPANION_NAMES[companion] ?? companion) : (note ?? null);

// 앞뒤 상태에서 달라진 값. 이유와 묶음 규칙은 diffSnapshots가 더한다.
function valueRows(
  before: DamiSnapshot,
  after: DamiSnapshot,
  { noteBefore, noteAfter }: NoteChange = {},
): ValueRow[] {
  const rows: ValueRow[] = [];
  const push = (key: string, label: string, b: string | null, a: string | null) =>
    rows.push({ key, label, before: b, after: a ?? NONE });

  if (!sameRegions(before, after)) {
    push(
      'region',
      '지역',
      labelsOf(before.selectedRegions, REGION_NAMES),
      labelsOf(after.selectedRegions, REGION_NAMES),
    );
  }
  if (!sameTripDate(before.tripDate, after.tripDate)) {
    const date = dateValues(before.tripDate, after.tripDate);
    push('tripDate', '여행 날짜', date.before, date.after);
  }
  const days = new Set([
    ...Object.keys(before.dayStartTimesByDay),
    ...Object.keys(after.dayStartTimesByDay),
  ]);
  for (const day of [...days].map(Number).sort((a, b) => a - b)) {
    const b = before.dayStartTimesByDay[day];
    const a = after.dayStartTimesByDay[day];
    if (b !== a) {
      push(`depart:${day}`, day === 1 ? '출발' : `${day}일째 출발`, b ?? null, a ?? null);
    }
  }
  const companionBefore = companionName(before.companion, noteBefore);
  const companionAfter = companionName(after.companion, noteAfter);
  if (companionBefore !== companionAfter) {
    push('companion', '동행', companionBefore, companionAfter);
  }
  if (sortedKey(before.stylePrefs) !== sortedKey(after.stylePrefs)) {
    push(
      'styles',
      '취향',
      labelsOf(before.stylePrefs, STYLE_NAMES),
      labelsOf(after.stylePrefs, STYLE_NAMES),
    );
  }
  if (sortedKey(before.travelModes) !== sortedKey(after.travelModes)) {
    push(
      'travelModes',
      '이동',
      labelsOf(before.travelModes, MODE_LABELS),
      labelsOf(after.travelModes, MODE_LABELS),
    );
  }
  const { added, removed } = basketDiff(before, after);
  if (added.length || removed.length) {
    // 개수가 같으면 "2곳 → 2곳"만으로는 무엇이 바뀌었는지 모른다.
    const detail =
      added.length === removed.length ? ` (${removed.length}곳 빼고 ${added.length}곳 담음)` : '';
    push(
      'basket',
      '바구니',
      `${before.basketItems.length}곳`,
      `${after.basketItems.length}곳${detail}`,
    );
  }
  for (const a of after.basketItems) {
    const b = before.basketItems.find((i) => i.contentId === a.contentId);
    if (!b) continue;
    const stay = (i: BasketItem) =>
      i.desiredStayMinutes === null ? null : formatMinutesDuration(i.desiredStayMinutes);
    const stayChanged = b.desiredStayMinutes !== a.desiredStayMinutes;
    if (b.priority !== a.priority) {
      // 한 장소의 두 가지가 함께 바뀌면 한 행에 적는다.
      const values = (i: BasketItem) =>
        [PRIORITY_LABELS[i.priority], stayChanged ? stay(i) : null].filter(Boolean).join(' · ');
      push(`place:${a.contentId}`, itemName(a), values(b), values(a));
    } else if (stayChanged) {
      push(`stay:${a.contentId}`, '머무는 시간', stay(b) ?? '기본', stay(a) ?? '기본');
    }
  }
  return rows;
}

function basketDiff(before: DamiSnapshot, after: DamiSnapshot) {
  const beforeIds = new Set(before.basketItems.map((i) => i.contentId));
  const afterIds = new Set(after.basketItems.map((i) => i.contentId));
  return {
    added: after.basketItems.filter((i) => !beforeIds.has(i.contentId)),
    removed: before.basketItems.filter((i) => !afterIds.has(i.contentId)),
  };
}

const RESET_TIMES = '출발 시각은 다시 정해 주세요.';

// 첫날 출발을 새로 정했으면 비워진 날만 말한다. 줄어든 여행에 없는 날은 다시 정할 것이 없다.
function resetTimesText(clearedDays: number[], after: DamiSnapshot): string | null {
  if (!clearedDays.length) return null;
  if (!after.dayStartTimesByDay[1]) return RESET_TIMES;
  const left = clearedDays.filter((day) => !after.tripDate || day <= after.tripDate.nights + 1);
  if (!left.length) return null;
  return `${Math.min(...left)}일째${left.length > 1 ? ' 이후' : ''} ${RESET_TIMES}`;
}

const joinSentences = (...parts: (string | null | undefined)[]) =>
  parts.filter(Boolean).join(' ') || null;

function namesOf(items: BasketItem[]): string {
  const [first] = items;
  return items.length > 1 ? `${itemName(first)} 외 ${items.length - 1}곳` : itemName(first);
}

function basketReason(before: DamiSnapshot, after: DamiSnapshot): string | null {
  // 지역이 바뀌며 비운 것은 지역 행이 말한다.
  if (!sameRegions(before, after)) return null;
  const { added, removed } = basketDiff(before, after);
  if (added.length && removed.length) {
    return `${withEulReul(namesOf(removed))} 빼고 ${withEulReul(namesOf(added))} 담았어요.`;
  }
  return added.length
    ? `${withEulReul(namesOf(added))} 담았어요.`
    : `${withEulReul(namesOf(removed))} 뺐어요.`;
}

function regionReason(before: DamiSnapshot, after: DamiSnapshot): string | null {
  if (!before.basketItems.length) return null;
  const name = labelsOf(before.selectedRegions, REGION_NAMES);
  const basket = name ? `${name} 바구니` : '바구니';
  return after.basketItems.length ? `${basket}는 비우고 새로 담았어요.` : `${basket}는 비웠어요.`;
}

function dateReason(before: TripDate | null, after: TripDate | null): string | null {
  if (!after || !sameStart(before, after)) return null;
  return `떠나는 날은 ${formatTripDays(after.startDate, 0)} 그대로예요.`;
}

function departReason(day: number, after: DamiSnapshot): string | null {
  const days = Object.keys(after.dayStartTimesByDay);
  if (day !== 1 || days.length !== 1 || !after.tripDate || after.tripDate.nights < 1) return null;
  const [hour, minute] = after.dayStartTimesByDay[1].split(':').map(Number);
  return `첫째 날만 ${hour}시${minute ? ` ${minute}분` : ''}에 떠나요.`;
}

// 담이가 이유를 주지 않았을 때 값만 보고 확실히 말할 수 있는 것. 없으면 null이다.
function ownReason(key: string, before: DamiSnapshot, after: DamiSnapshot): string | null {
  if (key === 'region') return regionReason(before, after);
  if (key === 'tripDate') return dateReason(before.tripDate, after.tripDate);
  if (key === 'basket') return basketReason(before, after);
  if (key.startsWith('depart:')) return departReason(Number(key.slice(7)), after);
  return null;
}

function reasonOf(
  key: string,
  reasons: DamiReasons,
  before: DamiSnapshot,
  after: DamiSnapshot,
): string | null {
  const [kind, contentId] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)];
  if (kind === 'place') return reasons[key] ?? reasons[`stay:${contentId}`] ?? null;
  if (kind === 'stay') {
    // 행 이름이 '머무는 시간'뿐이라 어느 장소인지는 늘 이유 줄에서 말한다.
    const item = after.basketItems.find((i) => i.contentId === contentId);
    const place = item ? `${itemName(item)}에서 머무는 시간이에요.` : null;
    return joinSentences(place, reasons[key]);
  }
  return reasons[key] ?? ownReason(key, before, after);
}

// 날짜·지역이 바뀌며 함께 비워진 출발 시각은 그 행의 이유 뒤에 적는다.
// 붙일 '바뀐' 행이 없으면(날짜를 처음 정함) 출발 시각 행을 그대로 둔다.
// 바구니에 담기만 한 것은 처음 정한 것과 같이 본다.
export function diffSnapshots(
  before: DamiSnapshot,
  after: DamiSnapshot,
  reasons: DamiReasons = {},
  notes: NoteChange = {},
): DamiChangeRow[] {
  const values = valueRows(before, after, notes);
  const changed = (key: string) => values.find((r) => r.key === key && r.before !== null);
  const host = changed('tripDate') ?? changed('region');
  const isCleared = ({ key, after: value }: ValueRow) =>
    key.startsWith('depart:') && value === NONE;
  const cleared = host ? values.filter(isCleared) : [];
  const resetTimes = resetTimesText(
    cleared.map((row) => Number(row.key.slice(7))),
    after,
  );
  const onlyAdded = !basketDiff(before, after).removed.length;
  return values
    .filter((row) => !cleared.includes(row))
    .map((row) => ({
      ...row,
      before: row.key === 'basket' && onlyAdded ? null : row.before,
      reason: joinSentences(
        reasonOf(row.key, reasons, before, after),
        row === host ? resetTimes : null,
      ),
    }));
}

// action의 reason을 변경 행에 맞춰 나눈다.
export function reasonsOf(actions: DamiAction[]): DamiReasons {
  const reasons: DamiReasons = {};
  for (const action of actions) {
    const reason = action.reason?.trim();
    if (!reason) continue;
    for (const key of rowKeysOf(action)) {
      // 담기와 빼기는 한 행이라 두 이유를 잇는다.
      reasons[key] = reasons[key] && reasons[key] !== reason ? `${reasons[key]} ${reason}` : reason;
    }
  }
  return reasons;
}

function rowKeysOf(action: DamiAction): string[] {
  const perPlace = (kind: string) => (action.contentIds ?? []).map((id) => `${kind}:${id}`);
  switch (action.type) {
    case 'SET_REGION':
      return ['region'];
    case 'SET_TRIP_DATE':
      return ['tripDate'];
    case 'SET_DEPART_TIME':
      return ['depart:1'];
    case 'SET_COMPANION':
      return ['companion'];
    case 'SET_STYLES':
      return ['styles'];
    case 'SET_TRAVEL_MODES':
      return ['travelModes'];
    case 'ADD_PLACES':
    case 'REMOVE_PLACE':
      return ['basket'];
    case 'SET_PRIORITY':
      return perPlace('place');
    case 'SET_STAY_MINUTES':
      return perPlace('stay');
  }
}

function buildChange(
  base: CardState & Pick<DamiChange, 'noteBefore' | 'noteAfter' | 'reasons'>,
): DamiChange | null {
  const view = cardView(base);
  const rows = diffSnapshots(view.before, view.after, base.reasons, base).map((row) =>
    // 처음 정한 값에 까닭을 적으면 바꾼 것처럼 읽힌다.
    base.decidedBefore && row.before === null ? { ...row, reason: null } : row,
  );
  if (!rows.length) return null;
  return { ...base, rows, undo: canUndo(base.before, base.after) ? 'available' : 'stayLimit' };
}

export function createDamiChange(
  input: CardState &
    Pick<DamiChange, 'noteBefore' | 'noteAfter'> & {
      actions: DamiAction[];
    },
): DamiChange | null {
  const { actions, ...base } = input;
  return buildChange({ ...base, reasons: reasonsOf(actions) });
}

// 같은 답에서 또 바뀌면 카드를 쌓지 않고 한 장으로 합친다. 처음 상태로 돌아왔으면 null이다.
// 되돌렸거나 그사이 다른 곳에서 바꾼 것이 있으면 합치지 않는다. 합치면 되돌리기가 그것까지 덮는다.
export function mergeDamiChange(prev: DamiChange | null, next: DamiChange): DamiChange | null {
  if (!prev || prev.undo === 'undone' || prev.undo === 'expired') return next;
  if (!sameSnapshot(prev.after, next.before) || prev.noteAfter !== next.noteBefore) return next;
  // 이번에 값이 그대로인 행만 앞 이유를 이어 쓴다. 값이 바뀌었으면 앞 이유는 이미 틀린 말이다.
  const touched = new Set(valueRows(next.before, next.after, next).map((row) => row.key));
  // 우선순위와 함께 바뀐 머무는 시간은 장소 행에 묶여 제 행이 없다.
  for (const { contentId, desiredStayMinutes } of next.after.basketItems) {
    const was = next.before.basketItems.find((i) => i.contentId === contentId);
    if (was && was.desiredStayMinutes !== desiredStayMinutes) touched.add(`stay:${contentId}`);
  }
  const kept = Object.entries(prev.reasons).filter(([key]) => !touched.has(key));
  return buildChange({
    before: prev.before,
    after: next.after,
    decidedBefore: prev.decidedBefore,
    decidedAfter: next.decidedAfter,
    noteBefore: prev.noteBefore,
    noteAfter: next.noteAfter,
    reasons: { ...Object.fromEntries(kept), ...next.reasons },
  });
}

// 카드에 그릴 행. 바뀐 값이 하나도 없으면(모두 처음 정함) 카드를 그리지 않는다.
// 되돌린 카드는 거꾸로 보여 주고, 바꾼 이유는 더는 맞지 않아 뺀다.
export function changeCardRows(
  change: Pick<DamiChange, 'rows' | 'undo'> & CardState & NoteChange,
): DamiChangeRow[] {
  if (!change.rows.some(isChangeRow)) return [];
  if (change.undo !== 'undone') return change.rows;
  const { before, after } = cardView(change);
  return valueRows(after, before, reversed(change)).map((row) => ({
    ...row,
    reason: null,
  }));
}

// 되돌린 뒤 담이 말. 하나만 바뀌었던 카드는 무엇으로 돌아갔는지 말한다.
export function undoneText(change: CardState & NoteChange): string {
  const { before, after } = cardView(change);
  const rows = valueRows(after, before, reversed(change));
  const { tripDate } = before;
  return rows.length === 1 && rows[0].key === 'tripDate' && tripDate
    ? `원래대로 ${formatNights(tripDate.nights)}로 돌려놨어요.`
    : '원래대로 돌려놨어요.';
}
