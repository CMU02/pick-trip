import {
  isNullOr,
  isNumber,
  isRecord,
  isRegion,
  isString,
  parseMessages,
  parseSnapshot,
  parseTrip,
  parseTurns,
} from "@/lib/dami/guards";
import { MAX_TALKS } from "@/lib/dami/talks";
import { TALK_CURRENT_KEY } from "@/lib/memberHint";
import type { DamiHistoryTurn, DamiMessage, DamiTrip } from "@/types/dami";
import type { TalkOwner, TalkRecord, TalkSummary } from "@/types/talk";

// 대화마다 한 칸을 쓴다. 한 칸에 모으면 두 탭이 서로의 대화를 덮어쓴다.
const KEY_PREFIX = "pick-trip-talk:";
const GUEST = "guest";
const LEGACY_KEY = "pick-trip-dami";
const VERSION = 1;
const MAX_MESSAGES = 40;
// 다른 대화를 모두 지워도 자리가 모자랄 때 한 번 더 시도하는 크기.
const FALLBACK_MESSAGES = 10;

const ownerPrefix = (owner: TalkOwner) => `${KEY_PREFIX}${owner ?? GUEST}:`;

const cellKey = (owner: TalkOwner, id: string) => `${ownerPrefix(owner)}${id}`;

function cellIds(owner: TalkOwner): string[] {
  const prefix = ownerPrefix(owner);
  return Object.keys(localStorage)
    .filter((key) => key.startsWith(prefix))
    .map((key) => key.slice(prefix.length));
}

function isThumb(value: unknown): value is NonNullable<TalkSummary["thumb"]> {
  return (
    isRecord(value) &&
    isNullOr(value.imageUrl, isString) &&
    (value.category === undefined || isString(value.category))
  );
}

function parseTalk(id: string, value: unknown): TalkRecord | null {
  if (!isRecord(value) || value.version !== VERSION) return null;
  const { title, region, placeCount, thumb, createdAt, updatedAt } = value;
  const messages = parseMessages(value.messages);
  const turns = parseTurns(value.turns);
  const snapshot = parseSnapshot(value.snapshot);
  if (
    !messages ||
    !turns ||
    !snapshot ||
    !isString(title) ||
    !isNullOr(region, isRegion) ||
    !isNumber(placeCount) ||
    !isNullOr(thumb, isThumb) ||
    !isNumber(createdAt) ||
    !isNumber(updatedAt)
  ) {
    return null;
  }
  return {
    id,
    title,
    region,
    placeCount,
    thumb,
    createdAt,
    updatedAt,
    messages,
    turns,
    snapshot,
  };
}

export function loadTalk(owner: TalkOwner, id: string): TalkRecord | null {
  try {
    const stored = localStorage.getItem(cellKey(owner, id));
    return stored === null ? null : parseTalk(id, JSON.parse(stored));
  } catch {
    return null;
  }
}

export function listTalks(owner: TalkOwner): TalkSummary[] {
  try {
    return cellIds(owner)
      .flatMap((id) => {
        const talk = loadTalk(owner, id);
        if (!talk) return [];
        const { messages, turns, snapshot, ...summary } = talk;
        return [summary];
      })
      .sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

// 읽을 수 없는 칸은 목록에도 나오지 않으므로 가장 먼저 지운다.
function oldestIds(owner: TalkOwner): string[] {
  return cellIds(owner)
    .map((id) => ({ id, updatedAt: loadTalk(owner, id)?.updatedAt ?? 0 }))
    .sort((a, b) => a.updatedAt - b.updatedAt)
    .map(({ id }) => id);
}

function writeItem(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

// 자리가 모자라면 그 사람의 오래된 대화부터 하나씩 지우며 다시 쓴다.
function writeTalk(
  owner: TalkOwner,
  id: string,
  body: string,
  shortBody?: string,
): boolean {
  const key = cellKey(owner, id);
  if (writeItem(key, body)) return true;
  const removed: [key: string, value: string][] = [];
  for (const oldId of oldestIds(owner)) {
    if (oldId === id) continue;
    const oldKey = cellKey(owner, oldId);
    removed.push([oldKey, localStorage.getItem(oldKey) ?? ""]);
    localStorage.removeItem(oldKey);
    if (writeItem(key, body)) return true;
  }
  if (shortBody !== undefined && writeItem(key, shortBody)) return true;
  // 지워도 소용이 없었으니 지난 대화라도 지킨다.
  for (const [oldKey, value] of removed) writeItem(oldKey, value);
  return false;
}

// keepId는 오래됐더라도 지우지 않는다. 방금 되돌린 대화가 바로 사라지지 않게 한다.
function dropOverLimit(owner: TalkOwner, keepId?: string) {
  const excess = cellIds(owner).length - MAX_TALKS;
  if (excess <= 0) return;
  const old = oldestIds(owner).filter((id) => id !== keepId);
  for (const id of old.slice(0, excess)) {
    localStorage.removeItem(cellKey(owner, id));
  }
}

function serialize(talk: TalkRecord, limit: number): string {
  return JSON.stringify({
    ...talk,
    version: VERSION,
    messages: talk.messages.slice(-limit),
    turns: talk.turns.slice(-limit),
  });
}

export function saveTalk(owner: TalkOwner, talk: TalkRecord): boolean {
  try {
    const isSaved = writeTalk(
      owner,
      talk.id,
      serialize(talk, MAX_MESSAGES),
      serialize(talk, FALLBACK_MESSAGES),
    );
    if (isSaved) dropOverLimit(owner, talk.id);
    return isSaved;
  } catch {
    return false;
  }
}

export function removeTalk(owner: TalkOwner, id: string): TalkRecord | null {
  const talk = loadTalk(owner, id);
  try {
    localStorage.removeItem(cellKey(owner, id));
  } catch {
    // 저장소를 쓸 수 없으면 지울 것도 없다.
  }
  return talk;
}

export function clearTalks(owner: TalkOwner): void {
  try {
    for (const id of cellIds(owner)) {
      localStorage.removeItem(cellKey(owner, id));
    }
  } catch {
    // 저장소를 쓸 수 없으면 지울 것도 없다.
  }
}

// keepId는 보고 있는 대화다. 회원의 대화가 이미 30개여도 밀려나지 않게 하고, 다른 대화를
// 옮길 자리를 내느라 지우지 않게 맨 나중에 옮긴다.
export function moveGuestTalks(uid: string, keepId?: string): void {
  try {
    const isKept = (id: string) => Number(id === keepId);
    const guestIds = cellIds(null).sort((a, b) => isKept(a) - isKept(b));
    for (const id of guestIds) {
      const guestKey = cellKey(null, id);
      const body = localStorage.getItem(guestKey) ?? "";
      // 먼저 지워 자리를 낸다. 두 벌을 함께 둘 만큼 남아 있지 않을 수 있다.
      localStorage.removeItem(guestKey);
      if (!writeTalk(uid, id, body)) writeItem(guestKey, body);
    }
    dropOverLimit(uid, keepId);
  } catch {
    // 저장소를 쓸 수 없으면 옮길 것도 없다.
  }
}

// ── 이 탭에서 보고 있는 대화 ──

export interface CurrentTalk {
  owner: TalkOwner;
  id: string;
  isReopened: boolean;
}

export function readCurrentTalk(): CurrentTalk | null {
  try {
    const stored = sessionStorage.getItem(TALK_CURRENT_KEY);
    const value: unknown = stored ? JSON.parse(stored) : null;
    if (!isRecord(value)) return null;
    const { owner, id, isReopened } = value;
    return isNullOr(owner, isString) &&
      isString(id) &&
      typeof isReopened === "boolean"
      ? { owner, id, isReopened }
      : null;
  } catch {
    return null;
  }
}

export function writeCurrentTalk(value: CurrentTalk | null): void {
  try {
    if (value) sessionStorage.setItem(TALK_CURRENT_KEY, JSON.stringify(value));
    else sessionStorage.removeItem(TALK_CURRENT_KEY);
  } catch {
    // 적지 못하면 새로고침했을 때 새 대화로 시작할 뿐이다.
  }
}

// ── 대화를 하나만 저장하던 때의 값 ──

export interface LegacyChat {
  owner: TalkOwner;
  messages: DamiMessage[];
  turns: DamiHistoryTurn[];
  trip: DamiTrip;
}

export function takeLegacyChat(): LegacyChat | null {
  try {
    const stored = sessionStorage.getItem(LEGACY_KEY);
    sessionStorage.removeItem(LEGACY_KEY);
    const value: unknown = stored ? JSON.parse(stored) : null;
    if (!isRecord(value) || value.version !== VERSION) return null;
    const { owner } = value;
    const messages = parseMessages(value.messages);
    const turns = parseTurns(value.turns);
    const trip = parseTrip(value.trip);
    return messages && turns && trip && isNullOr(owner, isString)
      ? { owner, messages, turns, trip }
      : null;
  } catch {
    return null;
  }
}
