import type { BasketItem } from "@/types/basket";
import { PRIORITY_LABELS } from "@/types/basket";
import type { Content } from "@/types/content";
import type {
  DamiChange,
  DamiHistoryTurn,
  DamiMessage,
  DamiPlace,
  DamiReply,
  DamiSnapshot,
  DamiSurface,
  DamiTrip,
} from "@/types/dami";
import { REGIONS, type Region } from "@/types/region";

// 브라우저에 저장해 둔 대화와 여행을 다시 읽을 때의 모양 검사.
// 화면이 그대로 그려도 터지지 않을 만큼만 본다.

type SentFrom = NonNullable<Extract<DamiMessage, { role: "user" }>["sentFrom"]>;

type Guard<T> = (value: unknown) => value is T;

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export const isString: Guard<string> = (v) => typeof v === "string";
export const isNumber: Guard<number> = (v) => typeof v === "number";

export function isListOf<T>(value: unknown, guard: Guard<T>): value is T[] {
  return Array.isArray(value) && value.every(guard);
}

export function isNullOr<T>(
  value: unknown,
  guard: Guard<T>,
): value is T | null {
  return value === null || guard(value);
}

export function isRegion(value: unknown): value is Region {
  return REGIONS.some((region) => region === value);
}

export function isOptional<T>(
  value: unknown,
  guard: Guard<T>,
): value is T | undefined {
  return value === undefined || guard(value);
}

const isRegionOrNull: Guard<Region | null> = (v) => isNullOr(v, isRegion);

function isMessage(value: unknown): value is DamiMessage {
  if (!isRecord(value) || !isString(value.id)) return false;
  switch (value.role) {
    case "user":
      return isString(value.text) && isOptional(value.sentFrom, isSentFrom);
    case "local":
      return (
        isString(value.text) &&
        isString(value.mood) &&
        Array.isArray(value.actions) &&
        value.actions.every(isLocalAction)
      );
    case "dami":
      return (
        isReply(value.reply) &&
        isListOf(value.changes, isChange) &&
        isNullOr(value.frozen, isSnapshot) &&
        isOptional(value.tripRegion, isRegionOrNull) &&
        (value.declined === undefined || value.declined === true) &&
        (value.reported === undefined || value.reported === true)
      );
    default:
      return false;
  }
}

function isSentFrom(value: unknown): value is SentFrom {
  if (!isRecord(value) || !isRecord(value.mapView)) return false;
  const { south, west, north, east } = value.mapView;
  return (
    [south, west, north, east].every(isNumber) && isRegionOrNull(value.region)
  );
}

function isLocalAction(value: unknown): boolean {
  if (!isRecord(value)) return false;
  if (value.kind === "retry") return isString(value.text);
  if (value.kind === "login") return isString(value.next);
  return value.kind === "explore";
}

function isTurn(value: unknown): value is DamiHistoryTurn {
  return (
    isRecord(value) &&
    isString(value.user) &&
    isNullOr(value.dami, isString) &&
    Array.isArray(value.places) &&
    value.places.every(
      (p) =>
        isRecord(p) &&
        isString(p.contentId) &&
        isString(p.title) &&
        isString(p.region),
    )
  );
}

function isTrip(value: unknown): value is DamiTrip {
  if (!isRecord(value)) return false;
  const { region, tripDate, companion, companionNote, departTime } = value;
  return (
    isRegionOrNull(region) &&
    (tripDate === null ||
      (isRecord(tripDate) &&
        isString(tripDate.startDate) &&
        isNumber(tripDate.nights))) &&
    isNullOr(companion, isString) &&
    isNullOr(companionNote, isString) &&
    isListOf(value.styles, isString) &&
    isListOf(value.travelModes, isString) &&
    isNullOr(departTime, isString)
  );
}

// 바구니에 담긴 콘텐츠는 목록 응답을 검증 없이 담은 것이라 주소·사진이 빌 수 있다.
// 그 때문에 대화 전체를 버리지 않게 꼭 필요한 값만 본다.
function isContent(value: unknown): value is Content {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isString(value.name) &&
    isRegion(value.region)
  );
}

function isPlace(value: unknown): value is DamiPlace {
  return (
    isRecord(value) &&
    isString(value.reason) &&
    isContent(value.content) &&
    "latitude" in value.content &&
    isNumber(value.content.latitude) &&
    "longitude" in value.content &&
    isNumber(value.content.longitude)
  );
}

export function isBasketItem(value: unknown): value is BasketItem {
  return (
    isRecord(value) &&
    isContent(value.content) &&
    isNumber(value.addedAt) &&
    (value.priority === null ||
      (isString(value.priority) && value.priority in PRIORITY_LABELS)) &&
    isNullOr(value.desiredStayMinutes, isNumber) &&
    (value.isStart === undefined || value.isStart === true)
  );
}

function isSnapshot(value: unknown): value is DamiSnapshot {
  return (
    isRecord(value) &&
    isTrip(value.trip) &&
    isListOf(value.basket, isBasketItem)
  );
}

function isChange(value: unknown): value is DamiChange {
  return (
    isRecord(value) &&
    Array.isArray(value.rows) &&
    value.rows.every(
      (row) =>
        isRecord(row) &&
        isString(row.label) &&
        isString(row.before) &&
        isString(row.after) &&
        isOptional(row.reason, isString),
    ) &&
    isSnapshot(value.before) &&
    isSnapshot(value.after) &&
    isOptional(value.basketTripBefore, isTrip) &&
    isOptional(value.basketTripAfter, isTrip) &&
    (value.undo === "available" ||
      value.undo === "undone" ||
      value.undo === "changed" ||
      value.undo === "expired")
  );
}

function isPart(value: unknown): boolean {
  if (!isRecord(value) || !isString(value.id)) return false;
  switch (value.kind) {
    case "PlaceCard":
      return isListOf(value.placeIds, isString);
    case "PlaceCompare":
      return (
        isListOf(value.placeIds, isString) &&
        value.placeIds.length === 2 &&
        isNullOr(value.recommendId, isString) &&
        isNullOr(value.reason, isString)
      );
    case "CompanionPicker":
      return isListOf(value.options, isString);
    case "AskDami":
      return isString(value.question) && isString(value.userMessage);
    default:
      return (
        value.kind === "DatePicker" ||
        value.kind === "PlanPreview" ||
        value.kind === "PrimaryButton"
      );
  }
}

function isSurface(value: unknown): value is DamiSurface {
  return (
    isRecord(value) &&
    isString(value.surfaceId) &&
    Array.isArray(value.parts) &&
    value.parts.every(isPart) &&
    isRecord(value.places) &&
    Object.values(value.places).every(isPlace) &&
    isRecord(value.compareFacts) &&
    Object.values(value.compareFacts).every((f) => isListOf(f, isString))
  );
}

function isReply(value: unknown): value is DamiReply {
  return (
    isRecord(value) &&
    isString(value.text) &&
    isString(value.mood) &&
    isListOf(value.places, isPlace) &&
    Array.isArray(value.actions) &&
    isListOf(value.suggestions, isString) &&
    isListOf(value.missing, isString) &&
    typeof value.readyToPlan === "boolean" &&
    (value.conditions === null || isListOf(value.conditions, isString)) &&
    isNullOr(value.companionNote, isString) &&
    isNullOr(value.surface, isSurface)
  );
}

// ── 예전에 저장한 모양에 없던 값을 null로 채운다. ──

function fillTrip(value: unknown): unknown {
  return isRecord(value) ? { companionNote: null, ...value } : value;
}

function fillSnapshot(value: unknown): unknown {
  return isRecord(value) ? { ...value, trip: fillTrip(value.trip) } : value;
}

function fillChange(value: unknown): unknown {
  return isRecord(value)
    ? {
        ...value,
        before: fillSnapshot(value.before),
        after: fillSnapshot(value.after),
      }
    : value;
}

function fillMessage(value: unknown): unknown {
  if (!isRecord(value) || value.role !== "dami") return value;
  const { reply, changes, frozen } = value;
  return {
    ...value,
    reply: isRecord(reply)
      ? { conditions: null, companionNote: null, ...reply }
      : reply,
    changes: Array.isArray(changes) ? changes.map(fillChange) : changes,
    frozen: fillSnapshot(frozen),
  };
}

// ── 저장된 값을 읽는다. 모양이 다르면 null이다. ──

export function parseTrip(value: unknown): DamiTrip | null {
  const filled = fillTrip(value);
  return isTrip(filled) ? filled : null;
}

export function parseSnapshot(value: unknown): DamiSnapshot | null {
  const filled = fillSnapshot(value);
  return isSnapshot(filled) ? filled : null;
}

export function parseMessages(value: unknown): DamiMessage[] | null {
  const filled: unknown = Array.isArray(value) ? value.map(fillMessage) : null;
  return isListOf(filled, isMessage) ? filled : null;
}

export function parseTurns(value: unknown): DamiHistoryTurn[] | null {
  return isListOf(value, isTurn) ? value : null;
}
