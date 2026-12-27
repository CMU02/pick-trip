import { placeCardPlaces, replyLayout } from "@/lib/dami/surfaceRules";
import { ApiError } from "@/lib/errors";
import type { Content } from "@/types/content";
import type {
  DamiChange,
  DamiHistoryTurn,
  DamiLocalAction,
  DamiLocalMessage,
  DamiMessage,
  DamiMissing,
  DamiPlace,
  DamiReply,
  DamiReplyMessage,
} from "@/types/dami";
import type { Region } from "@/types/region";

// 서버가 이전 턴 하나에서 받는 장소 수의 상한.
const MAX_TURN_PLACES = 12;
const UNKNOWN_ERROR = "잠시 후 다시 보내 주세요.";
const LOGIN_HINT = "로그인하면 더 대화할 수 있어요.";
// 일정을 만들 수 있는 가장 적은 장소 수.
const MIN_PLACES = 2;
// "제1박물관", "2박스"는 박 수가 아니다. 서버(DamiSpokenTrip)와 같은 기준이다.
const NIGHTS = /(?:^|\D)\d{1,2}\s*박(?![스물자])|당일치기/g;
const NOT_DECIDED =
  /말고|빼고|싫|취소|아니|아닌|안 ?[돼되]|못 ?[가갈]|어려[워우]/;

// 사용자가 마지막으로 말한 뒤에 붙은 메시지를 최근 것부터 돌려준다. 되돌리기·다시
// 보내기·부품은 이 안에 있는 것만 누를 수 있다.
function sinceLastUser(messages: DamiMessage[]): DamiMessage[] {
  const lastUser = messages.findLastIndex((m) => m.role === "user");
  return messages.slice(lastUser + 1).reverse();
}

export function activeReply(messages: DamiMessage[]): DamiReplyMessage | null {
  return sinceLastUser(messages).find((m) => m.role === "dami") ?? null;
}

export function latestChange(
  messages: DamiMessage[],
): { messageId: string; index: number; change: DamiChange } | null {
  for (const message of sinceLastUser(messages)) {
    if (message.role !== "dami") continue;
    const index = message.changes.length - 1;
    const change = message.changes[index];
    if (change) return { messageId: message.id, index, change };
  }
  return null;
}

export function retryTextOf(message: DamiLocalMessage): string | null {
  return message.actions.find((a) => a.kind === "retry")?.text ?? null;
}

export function retryableMessageId(messages: DamiMessage[]): string | null {
  return (
    sinceLastUser(messages).find(
      (m) => m.role === "local" && retryTextOf(m) !== null,
    )?.id ?? null
  );
}

// 말풍선에 그려지는 순서대로 모은 장소. 지도 핀 번호가 카드 번호와 같아지게 한다.
function visiblePlaces(reply: DamiReply): DamiPlace[] {
  const { surface } = reply;
  const places = [...replyLayout(reply).fixedPlaces];
  for (const part of surface?.parts ?? []) {
    if (!surface) break;
    if (part.kind === "PlaceCard") {
      places.push(...placeCardPlaces(surface, part));
    } else if (part.kind === "PlaceCompare") {
      places.push(...part.placeIds.flatMap((id) => surface.places[id] ?? []));
    }
  }
  const unique = new Map<string, DamiPlace>();
  for (const place of places) {
    if (!unique.has(place.content.id)) unique.set(place.content.id, place);
  }
  return [...unique.values()];
}

interface NumberedOptions {
  tripRegion: Region | null;
  // 마지막 답이 여행 지역을 바꾸려 하는데 아직 정해지지 않았는지.
  isMoving: boolean;
}

// 답이 온 뒤로 여행 지역이 바뀌어 추천한 곳이 지금 지역에 하나도 없는지. 지역이
// 그대로면 담이가 다른 지역을 추천한 것이고, 비었으면 옮겨 간 지역이 없으므로 남긴다.
const isLeftBehind = (
  { tripRegion }: DamiReplyMessage,
  places: DamiPlace[],
  now: Region | null,
) =>
  now !== null &&
  tripRegion !== undefined &&
  tripRegion !== now &&
  places.every(({ content }) => content.region !== now);

// 지도에 번호 핀으로 올릴 추천. 뒤에 장소 없는 답이 와도 남는다. options를 주면
// 지금 여행과 맞지 않는 답을 건너뛴다.
export function numberedPlaces(
  messages: DamiMessage[],
  options?: NumberedOptions,
): { messageId: string; places: DamiPlace[] } | null {
  const replies = messages.filter((m) => m.role === "dami").reverse();
  for (const [i, message] of replies.entries()) {
    const places = visiblePlaces(message.reply);
    if (places.length === 0) continue;
    if (options) {
      if (message.declined || (options.isMoving && i === 0)) continue;
      if (isLeftBehind(message, places, options.tripRegion)) continue;
    }
    return { messageId: message.id, places };
  }
  return null;
}

// 비교한 두 곳을 앞에 두어 "아까 왼쪽 거" 같은 말이 상한에 잘리지 않게 한다.
export function historyPlaces(reply: DamiReply): DamiHistoryTurn["places"] {
  const { surface } = reply;
  const compared =
    surface?.parts.flatMap((part) =>
      part.kind === "PlaceCompare"
        ? part.placeIds.flatMap((id) => surface.places[id] ?? [])
        : [],
    ) ?? [];
  const unique = new Map<string, Content>();
  for (const { content } of [...compared, ...reply.places]) {
    if (!unique.has(content.id)) unique.set(content.id, content);
  }
  return [...unique.values()].slice(0, MAX_TURN_PLACES).map((content) => ({
    contentId: content.id,
    title: content.name,
    region: content.region,
  }));
}

export function errorMessage(
  error: unknown,
  text: string,
  isGuest: boolean,
): Omit<DamiLocalMessage, "id" | "role"> {
  const retry: DamiLocalAction = { kind: "retry", text };
  const explore: DamiLocalAction = { kind: "explore" };
  const login: DamiLocalAction = { kind: "login", next: "/chat" };
  const bubble = (message: string, actions: DamiLocalAction[]) => ({
    mood: "sad" as const,
    text: message,
    actions,
  });

  // apiClient를 거친 오류가 아니면 코드·응답 모양 문제라 원문을 보여 주지 않는다.
  if (!(error instanceof ApiError)) return bubble(UNKNOWN_ERROR, [retry]);

  const { code, message, status } = error;
  switch (code) {
    case "DAMI_RATE_LIMITED":
      return isGuest
        ? bubble(`${message}\n${LOGIN_HINT}`, [login, explore])
        : bubble(message, [explore]);
    // 세션 갱신까지 실패한 경우다. 다시 보내면 비회원으로 이어진다.
    case "AUTH_REQUIRED":
    case "AUTH_EXPIRED_TOKEN":
      return bubble(message, [retry, login]);
    case "DAMI_TIMEOUT":
    case "DAMI_PROVIDER_FAILED":
    case "CLIENT_TIMEOUT":
      return bubble(message, [retry, explore]);
  }
  if (status === 0) return bubble(message, [retry]);
  return bubble(message, status >= 500 ? [retry, explore] : []);
}

/**
 * 사용자가 며칠 갈지 말했는지. 출발일이 없으면 여행 날짜로 남지 않지만, 출발일을 말하면
 * 서버가 앞서 들은 박 수와 합친다. 마지막에 한 말이 애매하면 모르는 것으로 본다.
 */
export function hasSpokenNights(messages: DamiMessage[]): boolean {
  for (const message of messages.toReversed()) {
    if (message.role !== "user") continue;
    const count = message.text.match(NIGHTS)?.length ?? 0;
    if (count > 0) return count === 1 && !NOT_DECIDED.test(message.text);
  }
  return false;
}

interface KnownForPlan {
  isNightsKnown: boolean;
  // 여행 지역에서 담은 곳의 수.
  placeCount: number;
  // 추천했지만 아직 담지 않은 곳의 수.
  recommendedCount: number;
}

/** 모르는 것만 묻는다. 장소는 말로 정하는 것이 아니라 담는 것이라 따로 말한다. */
export function missingSentence(
  missing: DamiMissing[],
  { isNightsKnown, placeCount, recommendedCount }: KnownForPlan,
): string {
  const asked: string[] = [];
  if (missing.includes("REGION")) asked.push("어느 지역으로 갈지");
  if (missing.includes("TRIP_DATE"))
    asked.push(isNightsKnown ? "언제 떠나는지" : "언제, 며칠 갈지");
  const tell = asked.length > 0 ? `${asked.join(", ")} 알려 주세요.` : null;
  if (!missing.includes("PLACES")) return `일정을 만들려면 ${tell}`;

  const from =
    recommendedCount >= MIN_PLACES - placeCount
      ? "추천한 곳에서"
      : "가 볼 곳을";
  const count = placeCount > 0 ? "한 곳 더" : "두 곳 이상";
  return `일정을 만들려면 ${from} ${count} ${tell ? `담고, ${tell}` : "담아 주세요."}`;
}
