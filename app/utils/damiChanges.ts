import { COMPANIONS, STYLE_OPTIONS } from '../constants/companions';
import { REGIONS } from '../constants/regions';
import { toBasketItem } from '../hooks/useBasket';
import type { BasketItem } from '../types/basket';
import type { CompanionType, StylePreference } from '../types/companion';
import type { Content } from '../types/content';
import type { DamiStep } from '../types/dami';
import type { TravelMode } from '../types/itinerary';
import { PRIORITY_LABELS } from '../types/priority';
import type { TripDate } from '../types/trip';
import { formatMinutesDuration, toDurationType } from './tripDate';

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
  label: string;
  before: string;
  after: string;
}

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

function formatDate(t: TripDate | null, withYear: boolean): string {
  if (!t) return NONE;
  const d = t.startDate;
  const span = t.nights <= 0 ? '당일치기' : `${t.nights}박 ${t.nights + 1}일`;
  return `${withYear ? `${d.getFullYear()}년 ` : ''}${d.getMonth() + 1}월 ${d.getDate()}일 출발 · ${span}`;
}

function labelsOf(values: string[], names: Record<string, string>): string {
  return values.length === 0 ? NONE : values.map((v) => names[v] ?? v).join(', ');
}

const toNames = (list: { id: string; name?: string; label?: string }[]) =>
  Object.fromEntries(list.map((x) => [x.id, (x.name ?? x.label) as string]));
const REGION_NAMES = toNames(REGIONS);
const COMPANION_NAMES = toNames(COMPANIONS);
const STYLE_NAMES = toNames(STYLE_OPTIONS);

// today는 쓰지 않는다 — 연도 접두는 앞뒤 연도가 다를 때만 붙는다.
export function diffSnapshots(
  before: DamiSnapshot,
  after: DamiSnapshot,
  _today?: Date,
): DamiChangeRow[] {
  const rows: DamiChangeRow[] = [];
  const push = (label: string, b: string, a: string) => rows.push({ label, before: b, after: a });

  // sameSnapshot과 같이 순서를 본다. 첫 지역이 여행 지역이다.
  if (before.selectedRegions.join('\u0000') !== after.selectedRegions.join('\u0000')) {
    push(
      '지역',
      labelsOf(before.selectedRegions, REGION_NAMES),
      labelsOf(after.selectedRegions, REGION_NAMES),
    );
  }
  if (!sameTripDate(before.tripDate, after.tripDate)) {
    const withYear =
      !!before.tripDate &&
      !!after.tripDate &&
      before.tripDate.startDate.getFullYear() !== after.tripDate.startDate.getFullYear();
    push('여행 날짜', formatDate(before.tripDate, withYear), formatDate(after.tripDate, withYear));
  }
  if (before.companion !== after.companion) {
    push(
      '동행',
      before.companion ? (COMPANION_NAMES[before.companion] ?? before.companion) : NONE,
      after.companion ? (COMPANION_NAMES[after.companion] ?? after.companion) : NONE,
    );
  }
  if (sortedKey(before.stylePrefs) !== sortedKey(after.stylePrefs)) {
    push(
      '스타일',
      labelsOf(before.stylePrefs, STYLE_NAMES),
      labelsOf(after.stylePrefs, STYLE_NAMES),
    );
  }
  if (sortedKey(before.travelModes) !== sortedKey(after.travelModes)) {
    push(
      '이동수단',
      labelsOf(before.travelModes, MODE_LABELS),
      labelsOf(after.travelModes, MODE_LABELS),
    );
  }
  const days = new Set([
    ...Object.keys(before.dayStartTimesByDay),
    ...Object.keys(after.dayStartTimesByDay),
  ]);
  for (const day of [...days].map(Number).sort((a, b) => a - b)) {
    const b = before.dayStartTimesByDay[day];
    const a = after.dayStartTimesByDay[day];
    if (b !== a) push(day === 1 ? '첫째 날 출발' : `${day}일째 출발`, b ?? NONE, a ?? NONE);
  }
  const beforeIds = new Set(before.basketItems.map((i) => i.contentId));
  const afterIds = new Set(after.basketItems.map((i) => i.contentId));
  const added = [...afterIds].filter((id) => !beforeIds.has(id)).length;
  const removed = [...beforeIds].filter((id) => !afterIds.has(id)).length;
  if (added > 0 || removed > 0) {
    // 개수가 같으면 "2곳 → 2곳"만으로는 무엇이 바뀌었는지 모른다.
    const detail = beforeIds.size === afterIds.size ? ` (${removed}곳 빼고 ${added}곳 담음)` : '';
    push('바구니', `${before.basketItems.length}곳`, `${after.basketItems.length}곳${detail}`);
  }
  for (const a of after.basketItems) {
    const b = before.basketItems.find((i) => i.contentId === a.contentId);
    if (!b) continue;
    const name = a.title?.trim() || a.contentId;
    if (b.priority !== a.priority) {
      push(`${name} 우선순위`, PRIORITY_LABELS[b.priority], PRIORITY_LABELS[a.priority]);
    }
    if (b.desiredStayMinutes !== a.desiredStayMinutes) {
      const fmt = (m: number | null) => (m === null ? '기본' : formatMinutesDuration(m));
      push(`${name} 머무는 시간`, fmt(b.desiredStayMinutes), fmt(a.desiredStayMinutes));
    }
  }
  return rows;
}
