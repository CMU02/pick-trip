import type { Content } from "@/types/content";
import type { DamiMessage } from "@/types/dami";
import { REGION_LABELS, type Region } from "@/types/region";
import type { TalkSummary } from "@/types/talk";

// 지난 대화를 목록에 적고 다시 열 때의 판단만 모았다.

export const MAX_TALKS = 30;
export const INTERRUPTED = "답을 받기 전에 화면이 닫혔어요.";

const DAY_MS = 24 * 60 * 60 * 1000;

function recommendedPlaces(messages: DamiMessage[]): Content[] {
  const places = new Map<string, Content>();
  for (const message of messages) {
    if (message.role !== "dami") continue;
    const { places: listed, surface } = message.reply;
    for (const { content } of [
      ...listed,
      ...Object.values(surface?.places ?? {}),
    ]) {
      places.set(content.id, content);
    }
  }
  return [...places.values()];
}

// 이 대화가 이야기한 지역. 한 지역만 추천한 가장 최근 답을 따른다. 지역을 바꾸지 않기로
// 한 답은 지도에 올리지 않으므로 여기서도 뺀다.
export function talkRegion(messages: DamiMessage[]): Region | null {
  for (const message of messages.toReversed()) {
    if (message.role === "dami" && message.declined) continue;
    const regions = new Set(recommendedPlaces([message]).map((c) => c.region));
    if (regions.size === 1) return [...regions][0];
  }
  return null;
}

// 묻지 않은 대화는 목록에 남기지 않으므로 null이다.
export function summarizeTalk(
  messages: DamiMessage[],
): Omit<TalkSummary, "id" | "createdAt" | "updatedAt"> | null {
  const first = messages.find((message) => message.role === "user");
  if (!first) return null;
  const places = recommendedPlaces(messages);
  const region = talkRegion(messages);
  // 옆에 적는 지역과 어긋나지 않게 그 지역의 사진을 쓴다.
  const local = region ? places.filter((c) => c.region === region) : places;
  const cover = local.find((c) => c.imageUrl?.trim()) ?? local[0];
  return {
    title: first.text.replace(/\s+/g, " ").trim(),
    region,
    placeCount: places.length,
    thumb: cover
      ? { imageUrl: cover.imageUrl, category: cover.category }
      : null,
  };
}

// 다시 연 대화의 메시지. 그 뒤로 여행이 달라졌을 수 있어 되돌리기를 닫고, 지금 지역의
// 지도에서도 추천한 곳이 핀으로 남도록 답의 여행 지역을 지금 여행에 맞춘다.
export function restoreMessages(
  messages: DamiMessage[],
  tripRegion: Region | null,
  makeId: () => string,
): DamiMessage[] {
  const restored = messages.map((message): DamiMessage => {
    if (message.role !== "dami") return message;
    return {
      ...message,
      tripRegion,
      changes: message.changes.map((change) =>
        change.undo === "available" ? { ...change, undo: "expired" } : change,
      ),
    };
  });
  const last = restored.at(-1);
  if (last?.role === "user") {
    restored.push({
      id: makeId(),
      role: "local",
      mood: "sad",
      text: INTERRUPTED,
      actions: [{ kind: "retry", text: last.text }],
    });
  }
  return restored;
}

const startOfDay = (time: number) => new Date(time).setHours(0, 0, 0, 0);

// 서머타임이 있는 시간대에서는 하루가 24시간이 아닐 수 있어 반올림한다.
const daysAgo = (time: number, now: number) =>
  Math.round((startOfDay(now) - startOfDay(time)) / DAY_MS);

type TalkGroupTitle = "오늘" | "어제" | "이전";

export function groupTalks(
  talks: TalkSummary[],
  now: number,
): { title: TalkGroupTitle; talks: TalkSummary[] }[] {
  const titleOf = (talk: TalkSummary): TalkGroupTitle => {
    const days = daysAgo(talk.updatedAt, now);
    if (days <= 0) return "오늘";
    return days === 1 ? "어제" : "이전";
  };
  return (["오늘", "어제", "이전"] as const).flatMap((title) => {
    const group = talks.filter((talk) => titleOf(talk) === title);
    return group.length > 0 ? [{ title, talks: group }] : [];
  });
}

function formatClock(time: number): string {
  const date = new Date(time);
  const hours = date.getHours();
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${hours < 12 ? "오전" : "오후"} ${hours % 12 || 12}:${minutes}`;
}

function formatDay(time: number, now: number): string {
  const date = new Date(time);
  const day = `${date.getMonth() + 1}월 ${date.getDate()}일`;
  return date.getFullYear() === new Date(now).getFullYear()
    ? day
    : `${date.getFullYear()}년 ${day}`;
}

// 묶음 제목이 날짜를 말해 주는 오늘·어제는 시각만 적는다.
export function talkMeta(talk: TalkSummary, now: number): string {
  const { region, placeCount, updatedAt } = talk;
  return [
    ...(region ? [REGION_LABELS[region]] : []),
    placeCount > 0 ? `추천 ${placeCount}곳` : "추천 없음",
    daysAgo(updatedAt, now) <= 1
      ? formatClock(updatedAt)
      : formatDay(updatedAt, now),
  ].join(" · ");
}
