import { ADDED_REASON } from "@/lib/itineraryEdit";
import type { DamiMessage, DamiReply } from "@/types/dami";
import type { Day } from "@/types/itinerary";

// 신고에 싣는 글. 화면에 보이는 것 가운데 AI가 쓴 것만 모은다.

const joinLines = (lines: string[]) =>
  [...new Set(lines.map((line) => line.trim()).filter(Boolean))].join("\n");

/** 그 답을 부른 질문. 오래된 말이 잘려 나가 없으면 null이다. */
export function questionBefore(
  messages: DamiMessage[],
  replyId: string,
): string | null {
  const index = messages.findIndex((message) => message.id === replyId);
  const before = messages
    .slice(0, Math.max(0, index))
    .findLast((message) => message.role !== "local");
  return before?.role === "user" ? before.text : null;
}

export function replyAiText({ text, places, surface }: DamiReply): string {
  const all = [...places, ...Object.values(surface?.places ?? {})];
  return joinLines([
    text,
    ...all.flatMap(({ content, reason }) =>
      reason ? [`${content.name}: ${reason}`] : [],
    ),
  ]);
}

/** AI가 쓴 글이 하나도 없으면 빈 문자열이다. */
export function itineraryAiText(
  days: Day[],
  adjustments: string[] = [],
): string {
  return joinLines([
    ...days.flatMap(({ items, dayNotes }) => [
      ...items.flatMap(({ title, reason, notes }) =>
        [reason === ADDED_REASON ? "" : reason, ...(notes ?? [])]
          .filter(Boolean)
          .map((line) => `${title}: ${line}`),
      ),
      ...(dayNotes ?? []),
    ]),
    ...adjustments,
  ]);
}
