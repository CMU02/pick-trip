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
import { REGIONS } from "@/types/region";

const STORAGE_KEY = "pick-trip-dami";
const VERSION = 1;
const MAX_MESSAGES = 40;
// 저장 한도를 넘었을 때 한 번 더 시도하는 크기.
const FALLBACK_MESSAGES = 10;

export interface StoredDamiChat {
  messages: DamiMessage[];
  turns: DamiHistoryTurn[];
  trip: DamiTrip;
  // 대화의 주인인 회원 uid. 비회원 대화면 null이다.
  owner: string | null;
}

export function clearDamiChat(): void {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // 저장소를 쓸 수 없으면 지울 것도 없다.
  }
}

export function saveDamiChat(chat: StoredDamiChat): void {
  for (const limit of [MAX_MESSAGES, FALLBACK_MESSAGES]) {
    try {
      sessionStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          version: VERSION,
          messages: chat.messages.slice(-limit),
          turns: chat.turns.slice(-limit),
          trip: chat.trip,
          owner: chat.owner,
        }),
      );
      return;
    } catch {
      // 다음 크기로 다시 시도한다.
    }
  }
  // 옛 대화를 남겨 두면 새로고침했을 때 지난 상태로 돌아간다.
  clearDamiChat();
}

export function loadDamiChat(): StoredDamiChat | null {
  try {
    const stored = sessionStorage.getItem(STORAGE_KEY);
    const value: unknown = stored ? JSON.parse(stored) : null;
    return isStoredChat(value) ? value : null;
  } catch {
    return null;
  }
}

// ── 모양 검사. 화면이 그대로 그려도 터지지 않을 만큼만 본다. ──

type Guard<T> = (value: unknown) => value is T;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const isString: Guard<string> = (v) => typeof v === "string";
const isNumber: Guard<number> = (v) => typeof v === "number";

function isListOf<T>(value: unknown, guard: Guard<T>): value is T[] {
  return Array.isArray(value) && value.every(guard);
}

function isNullOr<T>(value: unknown, guard: Guard<T>): value is T | null {
  return value === null || guard(value);
}

function isRegion(value: unknown): boolean {
  return REGIONS.some((region) => region === value);
}

function isStoredChat(value: unknown): value is StoredDamiChat {
  return (
    isRecord(value) &&
    value.version === VERSION &&
    isListOf(value.messages, isMessage) &&
    isListOf(value.turns, isTurn) &&
    isTrip(value.trip) &&
    isNullOr(value.owner, isString)
  );
}

function isMessage(value: unknown): value is DamiMessage {
  if (!isRecord(value) || !isString(value.id)) return false;
  switch (value.role) {
    case "user":
      return isString(value.text);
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
        isNullOr(value.frozen, isSnapshot)
      );
    default:
      return false;
  }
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
  const { region, tripDate, companion, departTime } = value;
  return (
    (region === null || isRegion(region)) &&
    (tripDate === null ||
      (isRecord(tripDate) &&
        isString(tripDate.startDate) &&
        isNumber(tripDate.nights))) &&
    isNullOr(companion, isString) &&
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

function isBasketItem(value: unknown): value is BasketItem {
  return (
    isRecord(value) &&
    isContent(value.content) &&
    isNumber(value.addedAt) &&
    (value.priority === null ||
      (isString(value.priority) && value.priority in PRIORITY_LABELS)) &&
    isNullOr(value.desiredStayMinutes, isNumber)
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
        isString(row.after),
    ) &&
    isSnapshot(value.before) &&
    isSnapshot(value.after) &&
    (value.undo === "available" ||
      value.undo === "undone" ||
      value.undo === "changed")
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
    isNullOr(value.surface, isSurface)
  );
}
