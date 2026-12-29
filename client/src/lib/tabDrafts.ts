import type { StoreApi } from "zustand";

import { parseDateKey } from "@/lib/dami/actions";
import {
  isBasketItem,
  isListOf,
  isNullOr,
  isNumber,
  isOptional,
  isRecord,
  isRegion,
  isString,
} from "@/lib/dami/guards";
import type { ParsedApiError } from "@/lib/errors";
import { withEmptyDays } from "@/lib/itineraryEdit";
import type { DraftPhase, DraftRequest } from "@/stores/itineraryDraftStore";
import {
  ALL_TRAVEL_MODES,
  DAY_START_TIME_MAX,
  DAY_START_TIME_MIN,
  type Day,
  type Item,
  type ItineraryGenerateRequest,
  type ItineraryGenerateResponse,
  type ItineraryResponse,
  type ItinerarySuggestion,
  type ItineraryVariant,
  type TravelMode,
} from "@/types/itinerary";
import {
  COMPANION_CONDITIONS,
  type CompanionCondition,
} from "@/types/travel-condition";

// 만들거나 고치던 것을 이 탭의 sessionStorage에 적어, 화면이 새로 고쳐져도 되살린다.
// 휴대폰에서는 화면을 당기기만 해도 새로 고쳐진다.

const KEY_PREFIX = "pick-trip-draft:";
// 적는 모양을 바꾸면 올린다. 옛 판은 읽지 않고 지운다.
const VERSION = 1;

/** 만들거나 고친 회원의 uid. 비회원이거나 아직 누구인지 모르면 null이다. */
export type DraftOwner = string | null;

/** 되살릴 것을 둔 스토어가 갖출 것. */
export interface OwnedDraft {
  // 로그인하면 회원의 것이 되고, 세션이 풀려도 비회원의 것으로 돌아가지 않는다.
  owner: DraftOwner;
  // 세션을 확인했다. 이 사람에게 보여도 되는 것을 되살린다. 비회원이면 null이다.
  claim: (uid: DraftOwner) => void;
  // 로그아웃했거나 다른 회원이 되었다. 저장소에 남은 것과 주인까지 비운다.
  release: () => void;
  // 다른 탭에서 로그아웃했는데 이 탭은 누구였는지 모른다. 회원의 것일 때만 비운다.
  forgetMember: () => void;
}

interface TabDraftOptions<S, T> {
  name: string;
  // 함께 적을 값의 묶음. 바뀐 묶음만 다시 적으므로 작고 자주 바뀌는 값은 따로 둔다.
  // 첫 묶음만 있으면 되살릴 수 있다. 나머지는 없거나 깨져도 parse가 채운다.
  groups: (keyof S & keyof T & string)[][];
  // 적을 값. 남길 것이 없으면 null이고, 적어 둔 것도 지운다.
  pick: (state: S) => T | null;
  parse: (value: Record<string, unknown>) => T | null;
  // 스토어에 되살릴 값.
  revive: (kept: T) => Partial<S>;
  // 무엇을 만들었는지 담겨 있지 않아, 로그인이 풀린 뒤 비회원에게 되살려도 되는지.
  isBlank?: (kept: T) => boolean;
}

/** 스토어가 바뀌면 저장소에 적고, 누구인지 확인되면(claim) 되살린다. */
export function keepInTab<S extends OwnedDraft, T extends object>(
  store: StoreApi<S>,
  { name, groups, pick, parse, revive, isBlank }: TabDraftOptions<S, T>,
) {
  const fields = groups.flat();
  const keys = groups.map((_, i) => `${KEY_PREFIX}${name}${i ? `:${i}` : ""}`);

  // 적지 못해 지웠으면 바뀌지 않은 묶음도 저장소에 없다. 다음에는 모두 적는다.
  let isErased = false;

  // 새로 열린 뒤로 이 화면에서 만들거나 비운 적이 없는지. 세션은 다시 확인하기도 하므로,
  // 그사이 바꾼 것을 저장소의 것으로 덮지 않게 한다.
  function isUntouched(state: S): boolean {
    const initial = store.getInitialState();
    return fields.every((field) => state[field] === initial[field]);
  }

  function clear() {
    try {
      for (const key of keys) sessionStorage.removeItem(key);
    } catch {
      // 저장소를 쓸 수 없으면 지울 것도 없다.
    }
  }

  function write(state: S, prev: S) {
    const next = pick(state);
    if (!next) {
      clear();
      return;
    }
    const isRewriting = isErased || prev.owner !== state.owner;
    const before = isRewriting ? null : pick(prev);
    try {
      groups.forEach((group, i) => {
        if (before && group.every((f) => next[f] === before[f])) return;
        const values = Object.fromEntries(group.map((f) => [f, next[f]]));
        sessionStorage.setItem(
          keys[i],
          JSON.stringify({ version: VERSION, owner: state.owner, ...values }),
        );
      });
      isErased = false;
    } catch {
      // 옛것을 남겨 두면 새로 고쳤을 때 방금 고친 것 대신 나온다.
      clear();
      isErased = true;
    }
  }

  function readGroup(key: string): Record<string, unknown> | null {
    try {
      const value: unknown = JSON.parse(sessionStorage.getItem(key) ?? "null");
      return isRecord(value) && value.version === VERSION ? value : null;
    } catch {
      // JSON이 깨졌거나 저장소를 쓸 수 없다.
      return null;
    }
  }

  function read(): { owner: DraftOwner; kept: T } | null {
    const [first, ...others] = keys.map(readGroup);
    if (first && isNullOr(first.owner, isString)) {
      const { owner } = first;
      const mine = others.filter((group) => group?.owner === owner);
      const kept = parse(Object.assign({}, first, ...mine));
      if (kept) return { owner, kept };
    }
    clear();
    return null;
  }

  function claim(uid: DraftOwner) {
    const { owner, release } = store.getState();
    if (uid !== null && owner !== null && owner !== uid) release();

    let revived: Partial<S> | null = null;
    if (isUntouched(store.getState())) {
      const stored = read();
      const isShown =
        stored &&
        (stored.owner === null ||
          stored.owner === uid ||
          (uid === null && isBlank?.(stored.kept)));
      if (isShown) revived = revive(stored.kept);
      // 다른 회원의 것은 지운다. 지금 비회원이면 그 회원이 다시 로그인할 때까지 둔다.
      else if (uid !== null) clear();
    }
    store.setState({
      ...revived,
      owner: uid ?? store.getState().owner,
    } as Partial<S>);
  }

  function forgetMember() {
    const { owner, release } = store.getState();
    if (owner !== null) release();
    else if ((read()?.owner ?? null) !== null) clear();
  }

  store.subscribe((state, prev) => {
    if (!isUntouched(state)) write(state, prev);
  });

  return { claim, forgetMember, peek: () => read()?.kept ?? null };
}

// ── 모양 검사. 화면이 그대로 그려도 터지지 않는지 본다. 서버가 비워 보내도 그릴 수 있는
// 값이면 비어 있어도 받는다. ──

type Guard<T> = (value: unknown) => value is T;

const isStrings: Guard<string[]> = (v) => isListOf(v, isString);
const isNumberOrNull: Guard<number | null> = (v) => isNullOr(v, isNumber);
const isStringOrNull: Guard<string | null> = (v) => isNullOr(v, isString);
const isCount = (v: unknown): v is number =>
  Number.isInteger(v) && Number(v) >= 0;
const isDateKey = (v: unknown): v is string =>
  isString(v) && parseDateKey(v) !== null;
const isTravelMode = (v: unknown): v is TravelMode =>
  ALL_TRAVEL_MODES.some((mode) => mode === v);
const isCompanion = (v: unknown): v is CompanionCondition =>
  COMPANION_CONDITIONS.some(({ value }) => value === v);

const isItem = (v: unknown): v is Item =>
  isRecord(v) &&
  isString(v.itemId) &&
  isString(v.contentId) &&
  isOptional(v.title, isStringOrNull) &&
  isNumber(v.order) &&
  isOptional(v.reason, isStringOrNull) &&
  isOptional(v.startTime, isStringOrNull) &&
  isOptional(v.endTime, isStringOrNull) &&
  isOptional(v.notes, isStrings) &&
  isOptional(v.elevationGainMeters, isNumberOrNull) &&
  isOptional(v.inclinePenaltyMinutes, isNumberOrNull);

const isDay = (v: unknown): v is Day =>
  isRecord(v) &&
  isString(v.dayId) &&
  isCount(v.dayIndex) &&
  isListOf(v.items, isItem) &&
  isOptional(v.totalTravelMinutes, isNumberOrNull) &&
  isOptional(v.totalTravelKm, isNumberOrNull) &&
  isOptional(v.date, isStringOrNull) &&
  isOptional(v.dayNotes, isStrings);

const isDays: Guard<Day[]> = (v) => isListOf(v, isDay);

const isUnplaced = (v: unknown): v is { contentId: string } =>
  isRecord(v) &&
  isString(v.contentId) &&
  isOptional(v.title, isStringOrNull) &&
  isString(v.message);

const isVariant = (v: unknown): v is ItineraryVariant =>
  isRecord(v) &&
  isString(v.label) &&
  isTravelMode(v.travelMode) &&
  isOptional(v.title, isStringOrNull) &&
  isDays(v.days) &&
  isStrings(v.adjustments) &&
  isOptional(v.unplaced, (list) => isListOf(list, isUnplaced)) &&
  isRecord(v.metrics) &&
  isNumberOrNull(v.metrics.totalTravelMinutes) &&
  isNumberOrNull(v.metrics.totalWalkingMinutes) &&
  isNumberOrNull(v.metrics.totalTransitCost);

const isSuggestion = (v: unknown): v is ItinerarySuggestion =>
  isRecord(v) &&
  isString(v.message) &&
  isCount(v.dayIndex) &&
  isString(v.contentId) &&
  isStringOrNull(v.swapWithContentId);

function isGenerated(value: unknown): value is ItineraryGenerateResponse {
  return (
    isRecord(value) &&
    isOptional(value.title, isStringOrNull) &&
    isRegion(value.region) &&
    isDateKey(value.travelDate) &&
    isCount(value.duration) &&
    isDays(value.days) &&
    isStrings(value.adjustments) &&
    isListOf(value.variants, isVariant) &&
    value.variants.length > 0 &&
    isListOf(value.suggestions, isSuggestion)
  );
}

// 그 일정의 화면으로 보내는 데만 쓴다.
function isSaved(value: unknown): value is ItineraryResponse {
  return (
    isRecord(value) && isString(value.itineraryId) && value.itineraryId !== ""
  );
}

function isOptions(value: unknown): value is ItineraryGenerateRequest {
  return (
    isRecord(value) &&
    isOptional(value.mode, isString) &&
    isOptional(value.startContentId, isString) &&
    isOptional(value.travelModes, (v) => isListOf(v, isTravelMode)) &&
    isOptional(value.dayStartTimes, (v) => isListOf(v, isStringOrNull))
  );
}

function isRequest(value: unknown): value is DraftRequest {
  return (
    isRecord(value) &&
    isRegion(value.region) &&
    isDateKey(value.startDate) &&
    isCount(value.nights) &&
    isListOf(value.companions, isCompanion) &&
    isOptions(value.options) &&
    isListOf(value.items, isBasketItem)
  );
}

function isError(value: unknown): value is ParsedApiError {
  return (
    isRecord(value) &&
    isString(value.message) &&
    isOptional(value.code, isString) &&
    isOptional(value.traceId, isString)
  );
}

type KeptPhase = Exclude<DraftPhase, { status: "idle" | "error" }>;

/** 적어 두는 일정. 만드는 중이거나 저장을 마쳤으면 phase뿐이다. */
export interface KeptItineraryDraft {
  phase: KeptPhase;
  request?: DraftRequest;
  edited?: Record<number, Day[]>;
  closedSuggestions?: string[];
  variantIndex?: number;
  selectedDay?: number;
}

function parsePhase(value: unknown): KeptPhase | null {
  if (!isRecord(value)) return null;
  const { status, data, error } = value;
  switch (status) {
    case "loading":
      return { status };
    case "saved":
      return isSaved(data) ? { status, data } : null;
    case "loginPreview":
    case "saving":
      return isGenerated(data) ? { status, data } : null;
    case "preview":
      return isGenerated(data) && isOptional(error, isError)
        ? { status, data, ...(error && { error }) }
        : null;
    default:
      return null;
  }
}

// 고른 안이나 날이 어긋났다고 일정을 버리지 않는다.
const clampIndex = (value: unknown, length: number): number =>
  isCount(value) ? Math.min(value, Math.max(0, length - 1)) : 0;

export function parseItineraryDraft(
  value: Record<string, unknown>,
): KeptItineraryDraft | null {
  const phase = parsePhase(value.phase);
  if (!phase || phase.status === "loading" || phase.status === "saved") {
    return phase && { phase };
  }
  const { request, edited, closedSuggestions } = value;
  const { variants, duration } = phase.data;
  if (
    !isRequest(request) ||
    !isRecord(edited) ||
    !Object.entries(edited).every(
      ([key, days]) =>
        /^\d+$/.test(key) && Number(key) < variants.length && isDays(days),
    ) ||
    !isStrings(closedSuggestions)
  ) {
    return null;
  }
  const editedDays = edited as Record<number, Day[]>;
  const variantIndex = clampIndex(value.variantIndex, variants.length);
  const days = editedDays[variantIndex] ?? variants[variantIndex].days;
  return {
    phase,
    request,
    edited: editedDays,
    closedSuggestions,
    variantIndex,
    selectedDay: clampIndex(
      value.selectedDay,
      withEmptyDays(days, duration).length,
    ),
  };
}

export interface KeptTripEdits {
  edits: Record<string, Day[]>;
}

export function parseTripEdits({
  edits,
}: Record<string, unknown>): KeptTripEdits | null {
  return isRecord(edits) && Object.values(edits).every(isDays)
    ? { edits: edits as Record<string, Day[]> }
    : null;
}

export interface KeptDayStarts {
  tripKey: string;
  times: (string | null)[];
}

// 고를 수 있는 시각 밖이면 서버가 일정을 만들어 주지 않는다.
const isStartTime = (v: unknown): v is string =>
  isString(v) &&
  /^\d\d:[0-5]\d$/.test(v) &&
  v >= DAY_START_TIME_MIN &&
  v <= DAY_START_TIME_MAX;

export function parseDayStarts({
  tripKey,
  times,
}: Record<string, unknown>): KeptDayStarts | null {
  return isString(tripKey) &&
    isListOf(times, (v): v is string | null => isNullOr(v, isStartTime))
    ? { tripKey, times }
    : null;
}
