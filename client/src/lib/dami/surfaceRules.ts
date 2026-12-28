import { parseDateKey } from "@/lib/dami/actions";
import { companionLabel } from "@/lib/dami/snapshot";
import { dateToKey } from "@/lib/date";
import {
  formatDayDate,
  formatDuration,
  formatTravelMinutes,
} from "@/lib/itinerary";
import type {
  DamiAction,
  DamiCompanion,
  DamiPart,
  DamiPartOf,
  DamiPlace,
  DamiReply,
  DamiSurface,
  DamiTrip,
  TripDate,
} from "@/types/dami";
import { REGION_LABELS, type Region } from "@/types/region";
import { COMPANION_CONDITION_TO_SERVER } from "@/types/travel-condition";

const MAX_NIGHTS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
const HANGUL_FIRST = 0xac00;
const HANGUL_LAST = 0xd7a3;
const JONGSEONG_COUNT = 28;

// PlaceCard 부품이 가리키는 장소를 그 순서대로 꺼낸다. surface에 없는 id는 건너뛴다.
export function placeCardPlaces(
  surface: DamiSurface,
  part: DamiPartOf<"PlaceCard">,
): DamiPlace[] {
  return part.placeIds.flatMap((id) =>
    Object.hasOwn(surface.places, id) ? [surface.places[id]] : [],
  );
}

// 고정 화면에서 부품과 겹치는 요소만 숨긴다. 부품이 덮지 못한 장소는 고정 목록에 남긴다.
export function replyLayout(reply: DamiReply): {
  fixedPlaces: DamiPlace[];
  showBlockPlanButton: boolean;
  showFixedPlanButton: boolean;
  showSuggestions: boolean;
} {
  const { surface } = reply;
  if (!surface) {
    return {
      fixedPlaces: reply.places,
      showBlockPlanButton: true,
      showFixedPlanButton: true,
      showSuggestions: true,
    };
  }
  const has = (kind: DamiPart["kind"]) =>
    surface.parts.some((part) => part.kind === kind);
  const cardRendersPlace = surface.parts.some(
    (part) =>
      part.kind === "PlaceCard" && placeCardPlaces(surface, part).length > 0,
  );
  const shown = new Set(
    surface.parts.flatMap((part) => {
      if (part.kind === "PlaceCompare") return part.placeIds;
      if (part.kind === "PlaceCard") {
        return placeCardPlaces(surface, part).map((place) => place.content.id);
      }
      return [];
    }),
  );
  return {
    fixedPlaces: reply.places.filter((place) => !shown.has(place.content.id)),
    showBlockPlanButton: !has("PrimaryButton"),
    // 장소를 그린 PlaceCard가 있으면 일정 만들기 버튼은 거기에만 둔다.
    showFixedPlanButton: !has("PrimaryButton") && !cardRendersPlace,
    showSuggestions: !has("AskDami"),
  };
}

// 첫 탭은 시작일만 잡고 두 번째 탭에서 범위를 적용한다. 지난 날은 무시하고,
// 시작일보다 앞이거나 30박을 넘으면 새 시작일로 본다.
export function nextDateSelection(
  pendingStart: string | null,
  tapped: string,
  today: string,
): { pendingStart: string | null; apply: TripDate | null } {
  // 날이 바뀌어 지난 날이 된 시작일은 없는 것으로 본다.
  const start =
    pendingStart !== null && pendingStart >= today ? pendingStart : null;
  if (tapped < today) return { pendingStart: start, apply: null };
  const from = start === null ? null : parseDateKey(start);
  const to = parseDateKey(tapped);
  if (start === null || !from || !to)
    return { pendingStart: tapped, apply: null };
  // 서머타임이 있는 시간대에서는 하루가 24시간이 아닐 수 있어 반올림한다.
  const nights = Math.round((to.getTime() - from.getTime()) / DAY_MS);
  if (nights < 0 || nights > MAX_NIGHTS)
    return { pendingStart: tapped, apply: null };
  return { pendingStart: null, apply: { startDate: start, nights } };
}

function emptyAction(type: DamiAction["type"]): DamiAction {
  return {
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
  };
}

export function dateAction(tripDate: TripDate): DamiAction {
  return { ...emptyAction("SET_TRIP_DATE"), ...tripDate };
}

export function companionAction(companion: DamiCompanion): DamiAction {
  return {
    ...emptyAction("SET_COMPANION"),
    companion: COMPANION_CONDITION_TO_SERVER[companion],
  };
}

const formatDay = (key: string) =>
  formatDayDate(key)?.replace(" (", "(") ?? key;

export function formatTripRange({ startDate, nights }: TripDate): string {
  const start = parseDateKey(startDate);
  if (nights <= 0 || !start)
    return `${formatDay(startDate)} · ${formatDuration(nights)}`;
  const end = new Date(
    start.getFullYear(),
    start.getMonth(),
    start.getDate() + nights,
  );
  return `${formatDay(startDate)} → ${formatDay(dateToKey(end))} · ${formatDuration(nights)}`;
}

export function tripTitle(
  trip: DamiTrip,
  region: Region | null,
): { title: string; detail: string | null } {
  const name = region ? REGION_LABELS[region] : null;
  const duration = trip.tripDate ? formatDuration(trip.tripDate.nights) : null;
  let title = "새 여행";
  if (name) title = `${name} ${duration ?? "여행"}`;
  else if (duration) title = `${duration} 여행`;
  return {
    title,
    detail: companionLabel(trip),
  };
}

export function formatMinutes(m: number): string {
  return formatTravelMinutes(m) ?? "0분";
}

// 마지막 글자의 받침 번호. "부석사 [유네스코 세계유산]"처럼 괄호나 문장부호로 끝나면 그
// 앞 글자를 본다. 받침이 없으면 0이고, 한글이 아니면 알 수 없어 0으로 본다.
export function jongseongOf(word: string): number {
  const spoken = word.replace(/[\p{P}\s]+$/u, "");
  const code = spoken.charCodeAt(spoken.length - 1);
  return code >= HANGUL_FIRST && code <= HANGUL_LAST
    ? (code - HANGUL_FIRST) % JONGSEONG_COUNT
    : 0;
}

export function withEulReul(word: string): string {
  return jongseongOf(word) === 0 ? `${word}를` : `${word}을`;
}

function withEunNeun(word: string): string {
  return jongseongOf(word) === 0 ? `${word}는` : `${word}은`;
}

// 서버는 받침을 모를 때 "구성공원은(는)", "부석사을(를)"처럼 둘 다 적어 보낸다. 그 자리만
// 앞말에 맞는 조사로 바꾸고 나머지 문구는 그대로 둔다.
export function fillJosa(text: string): string {
  return text.replace(/은\(는\)|을\(를\)/g, (slot, offset: number) => {
    const before = text.slice(0, offset);
    const filled =
      slot === "은(는)" ? withEunNeun(before) : withEulReul(before);
    return filled.slice(before.length);
  });
}
