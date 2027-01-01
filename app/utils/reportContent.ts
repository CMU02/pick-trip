import type { DamiChatMessage } from '../hooks/useDamiChat';
import type { DamiReply } from '../types/dami';
import type { ItineraryStop } from '../types/itinerary';
import type { ReportInput } from '../types/report';

// 앱이 서버에 묻지 않고 만든 일정 미리보기 답의 surfaceId 앞머리. 저장한 대화를 다시 열어도 이걸로 가린다.
export const PLAN_PREVIEW_PREFIX = 'plan-preview-';
// 일정에 직접 더한 장소에 앱이 붙이는 이유
export const MANUAL_STOP_REASON = '직접 추가한 장소입니다.';

export const ALREADY_REPORTED_ITINERARY = '이미 신고한 일정 설명이에요.';

// 깃발을 둘 말풍선인지. AI가 쓴 답이 그대로 보일 때만이다. 오류 안내나 되돌린 뒤의 말처럼 앱이 쓴 글에는 두지 않는다.
export const canReportReply = (message: DamiChatMessage, shownText: string): boolean =>
  message.role === 'dami' &&
  message.reply.text === shownText &&
  shownText.trim() !== '' &&
  !message.reply.surface?.surfaceId.startsWith(PLAN_PREVIEW_PREFIX);

export function questionBefore(messages: DamiChatMessage[], reply: DamiReply): string | null {
  const index = messages.findIndex((m) => m.role === 'dami' && m.reply === reply);
  const question = messages.slice(0, Math.max(0, index)).findLast((m) => m.role === 'user');
  return question?.role === 'user' ? question.text : null;
}

// 신고할 담이의 답. 함께 보이는 장소의 추천 이유도 AI가 쓴 글이라 한 줄씩 잇는다.
export const replyAiText = ({ text, places }: Pick<DamiReply, 'text' | 'places'>): string =>
  [
    text,
    ...places.flatMap(({ content, reason }) =>
      reason?.trim() ? [`${content.name}: ${reason}`] : [],
    ),
  ].join('\n');

// 일정 화면에 보이는 AI 글. 장소별 이유·안내(어느 장소인지 함께)와 메모를 한 줄씩 잇는다. 하나도 없으면 빈 글이다.
export const itineraryAiText = (stops: ItineraryStop[], memos: string[]): string =>
  [
    ...stops.flatMap(({ title, reason, notes = [] }) =>
      [reason === MANUAL_STOP_REASON ? '' : reason, ...notes]
        .filter((text) => text?.trim())
        .map((text) => (title ? `${title}: ${text}` : text)),
    ),
    ...memos,
  ]
    .filter((text) => text?.trim())
    .join('\n');

const KEPT = 'PickTrip 운영팀에 전달돼요. 1년 뒤 지워요.';

// 신고 창의 제목과, 무엇이 누구에게 가는지 알리는 글
export function reportCopy(subject: Pick<ReportInput, 'target' | 'question'> | null) {
  if (subject?.target === 'ITINERARY') {
    return {
      title: '이 일정 설명에 어떤 문제가 있나요?',
      guide: `이 일정의 AI 설명이 ${KEPT}`,
    };
  }
  const sent = subject && subject.question === null ? '이 답이' : '이 답과 바로 앞 질문이';
  return { title: '이 답에 어떤 문제가 있나요?', guide: `담이의 ${sent} ${KEPT}` };
}
