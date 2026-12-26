import { parseDateKey } from "@/lib/dami/actions";
import { formatDuration, formatTravelMinutes } from "@/lib/itinerary";
import {
  type BasketItem,
  type BasketPriority,
  PRIORITY_LABELS,
} from "@/types/basket";
import type { Content } from "@/types/content";
import type {
  DamiChangeRow,
  DamiMissing,
  DamiSnapshot,
  DamiStep,
  DamiTrip,
  TripDate,
} from "@/types/dami";
import { TRAVEL_MODE_LABELS } from "@/types/itinerary";
import { REGION_LABELS, type Region } from "@/types/region";
import { COMPANION_CONDITION_LABELS } from "@/types/travel-condition";

const NONE = "정하지 않음";

export const EMPTY_TRIP: DamiTrip = {
  region: null,
  tripDate: null,
  companion: null,
  companionNote: null,
  styles: [],
  travelModes: [],
  departTime: null,
};

export function tripRegionOf(s: DamiSnapshot): Region | null {
  return s.trip.region ?? s.basket[0]?.content.region ?? null;
}

// 고른 동행이 없으면 말로 적어 둔 동행을 보여 준다.
export function companionLabel(trip: DamiTrip): string | null {
  return trip.companion
    ? COMPANION_CONDITION_LABELS[trip.companion]
    : trip.companionNote;
}

export function droppedByRegion(s: DamiSnapshot, region: Region): number {
  return s.basket.filter((item) => item.content.region !== region).length;
}

function mapItems(
  s: DamiSnapshot,
  contentIds: string[],
  patch: Partial<BasketItem>,
): DamiSnapshot {
  return {
    ...s,
    basket: s.basket.map((item) =>
      contentIds.includes(item.content.id) ? { ...item, ...patch } : item,
    ),
  };
}

export function applyStep(
  s: DamiSnapshot,
  step: DamiStep,
  added: Content[] = [],
): DamiSnapshot {
  const withTrip = (patch: Partial<DamiTrip>) => ({
    ...s,
    trip: { ...s.trip, ...patch },
  });
  switch (step.kind) {
    case "region":
      return {
        trip: { ...s.trip, region: step.region, departTime: null },
        basket: s.basket.filter((item) => item.content.region === step.region),
      };
    case "clearRegion":
      return withTrip({ region: null, departTime: null });
    case "tripDate":
      return withTrip({ tripDate: step.tripDate, departTime: null });
    case "clearTripDate":
      return withTrip({ tripDate: null, departTime: null });
    case "departTime":
      return withTrip({ departTime: step.time });
    case "companion":
      return withTrip({ companion: step.companion, companionNote: null });
    case "companionNote":
      return s.trip.companion ? s : withTrip({ companionNote: step.note });
    case "styles":
      return withTrip({ styles: [...step.styles] });
    case "travelModes":
      return withTrip({ travelModes: [...step.modes] });
    case "addPlaces": {
      const have = new Set(s.basket.map((item) => item.content.id));
      const fresh: BasketItem[] = [];
      for (const content of added) {
        if (have.has(content.id)) continue;
        have.add(content.id);
        fresh.push({
          content,
          addedAt: Date.now(),
          priority: null,
          desiredStayMinutes: null,
        });
      }
      return { ...s, basket: [...s.basket, ...fresh] };
    }
    case "removePlaces":
      return {
        ...s,
        basket: s.basket.filter(
          (item) => !step.contentIds.includes(item.content.id),
        ),
      };
    case "priority":
      return mapItems(s, step.contentIds, { priority: step.priority });
    case "stayMinutes":
      return mapItems(s, step.contentIds, { desiredStayMinutes: step.minutes });
  }
}

function sortedKey(values: string[]): string {
  return [...values].sort((a, b) => a.localeCompare(b)).join("\u0000");
}

function sameTripDate(a: TripDate | null, b: TripDate | null): boolean {
  if (!a || !b) return a === b;
  return a.startDate === b.startDate && a.nights === b.nights;
}

export function sameSnapshot(a: DamiSnapshot, b: DamiSnapshot): boolean {
  return (
    a.trip.region === b.trip.region &&
    sameTripDate(a.trip.tripDate, b.trip.tripDate) &&
    a.trip.companion === b.trip.companion &&
    a.trip.companionNote === b.trip.companionNote &&
    sortedKey(a.trip.styles) === sortedKey(b.trip.styles) &&
    sortedKey(a.trip.travelModes) === sortedKey(b.trip.travelModes) &&
    a.trip.departTime === b.trip.departTime &&
    a.basket.length === b.basket.length &&
    a.basket.every((item, i) => {
      const other = b.basket[i];
      return (
        item.content.id === other.content.id &&
        item.priority === other.priority &&
        item.desiredStayMinutes === other.desiredStayMinutes
      );
    })
  );
}

function formatDate(t: TripDate | null, withYear: boolean): string {
  const date = t && parseDateKey(t.startDate);
  if (!t || !date) return NONE;
  const year = withYear ? `${date.getFullYear()}년 ` : "";
  return `${year}${date.getMonth() + 1}월 ${date.getDate()}일 출발 · ${formatDuration(t.nights)}`;
}

function labelsOf<T extends string>(
  values: T[],
  names: Record<T, string>,
): string {
  return values.length === 0 ? NONE : values.map((v) => names[v]).join(", ");
}

const priorityLabel = (priority: BasketPriority | null) =>
  priority ? PRIORITY_LABELS[priority] : NONE;

const stayLabel = (minutes: number | null) =>
  formatTravelMinutes(minutes) ?? "기본";

export function diffSnapshots(
  before: DamiSnapshot,
  after: DamiSnapshot,
): DamiChangeRow[] {
  const rows: DamiChangeRow[] = [];
  const push = (label: string, b: string, a: string) => {
    if (b !== a) rows.push({ label, before: b, after: a });
  };
  const b = before.trip;
  const a = after.trip;

  if (b.region !== a.region) {
    const name = (region: Region | null) =>
      region ? REGION_LABELS[region] : NONE;
    push("지역", name(tripRegionOf(before)), name(tripRegionOf(after)));
  }
  if (!sameTripDate(b.tripDate, a.tripDate)) {
    const withYear =
      !!b.tripDate &&
      !!a.tripDate &&
      b.tripDate.startDate.slice(0, 4) !== a.tripDate.startDate.slice(0, 4);
    push(
      "여행 날짜",
      formatDate(b.tripDate, withYear),
      formatDate(a.tripDate, withYear),
    );
  }
  push("동행", companionLabel(b) ?? NONE, companionLabel(a) ?? NONE);
  if (sortedKey(b.styles) !== sortedKey(a.styles)) {
    push(
      "스타일",
      labelsOf(b.styles, COMPANION_CONDITION_LABELS),
      labelsOf(a.styles, COMPANION_CONDITION_LABELS),
    );
  }
  if (sortedKey(b.travelModes) !== sortedKey(a.travelModes)) {
    push(
      "이동수단",
      labelsOf(b.travelModes, TRAVEL_MODE_LABELS),
      labelsOf(a.travelModes, TRAVEL_MODE_LABELS),
    );
  }
  push("첫째 날 출발", b.departTime ?? NONE, a.departTime ?? NONE);

  const beforeItems = new Map(before.basket.map((i) => [i.content.id, i]));
  const afterIds = new Set(after.basket.map((i) => i.content.id));
  const added = [...afterIds].filter((id) => !beforeItems.has(id)).length;
  const removed = [...beforeItems.keys()].filter(
    (id) => !afterIds.has(id),
  ).length;
  if (added > 0 || removed > 0) {
    // 개수가 같으면 "2곳 → 2곳"만으로는 무엇이 바뀌었는지 모른다.
    const detail =
      beforeItems.size === afterIds.size
        ? ` (${removed}곳 빼고 ${added}곳 담음)`
        : "";
    rows.push({
      label: "바구니",
      before: `${before.basket.length}곳`,
      after: `${after.basket.length}곳${detail}`,
    });
  }
  for (const item of after.basket) {
    const old = beforeItems.get(item.content.id);
    if (!old) continue;
    const name = item.content.name.trim() || item.content.id;
    push(
      `${name} 우선순위`,
      priorityLabel(old.priority),
      priorityLabel(item.priority),
    );
    push(
      `${name} 머무는 시간`,
      stayLabel(old.desiredStayMinutes),
      stayLabel(item.desiredStayMinutes),
    );
  }
  return rows;
}

// 답의 readyToPlan이 아니라 지금 상태로 본다. 답 이후에 바구니가 바뀌었을 수 있다.
export function missingForPlan(s: DamiSnapshot): DamiMissing[] {
  const region = tripRegionOf(s);
  const missing: DamiMissing[] = [];
  if (!region) missing.push("REGION");
  if (!s.trip.tripDate) missing.push("TRIP_DATE");
  if (s.basket.filter((item) => item.content.region === region).length < 2)
    missing.push("PLACES");
  return missing;
}
