import { REGIONS } from '../../constants/regions';
import {
  asksForPlaces,
  type DamiChatMessage,
  lastRetryBubble,
  latestChange,
} from '../../hooks/useDamiChat';
import type { Content } from '../../types/content';
import type { DamiMood, DamiStepName } from '../../types/dami';
import { isChangeRow } from '../../utils/damiChanges';
import { latestReplyIndex } from '../../utils/damiConditions';
import { withRo } from '../../utils/josa';
import { answerPins, type LatestExchange, type MapAnswer } from '../../utils/mapAnswer';
import { canPlanAt, replyLayout } from '../dami/a2ui/surfaceRules';
import {
  addableCount,
  type CardContext,
  cardActionState,
  isMixedRegionGroup,
  replyHeadline,
} from '../dami/damiCardRules';
import {
  cardsOfReply,
  isRegionChoice,
  regionButtons,
  type StepButton,
  stepButtons,
} from '../dami/stepButtons';

export { isRegionChoice };

// 지도 위 대화를 어떻게 나눠 띄울지의 판단만 모았다. 컴포넌트는 이 결과를 그리기만 한다.

type DamiReplyMessage = Extract<DamiChatMessage, { role: 'dami' }>;

export const SEARCHING_TEXT = '지도에서 찾고 있어요';

export interface ReplyDisplay {
  bubble: boolean;
  // 장소 카드와 그 아래 버튼
  cards: boolean;
  // 부품·변경 카드·말풍선에 딸린 버튼
  extras: boolean;
}

// 한 질문에 말풍선이 이어질 때 앞 말풍선을 얼마나 남길지. 뒤 말이 앞말을 뒤집으면 앞말을 숨긴다.
// 앱이 스스로 하는 말은 표정으로 갈린다: neutral 지역을 그대로 둠, thinking 모자란 것을 물음, sad 실패.
export function replyDisplays(messages: DamiChatMessage[]): Map<DamiChatMessage, ReplyDisplay> {
  const displays = new Map<DamiChatMessage, ReplyDisplay>();
  let following: Extract<DamiChatMessage, { role: 'dami-local' }>[] = [];
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i];
    if (message.role === 'user') {
      following = [];
      continue;
    }
    const last = following.at(-1);
    const asked = last?.mood === 'thinking';
    if (message.role === 'dami-local') {
      const repeated = message.mood === 'thinking' && asked;
      displays.set(message, { bubble: !repeated, cards: false, extras: !repeated });
      following = [message, ...following];
      continue;
    }
    const { reply, change } = message;
    const kept = following.some(({ mood }) => mood === 'neutral');
    const bare = !reply.places.length && !reply.surface?.parts.length && !change;
    const refuted = bare && following[0]?.mood === 'sad';
    displays.set(message, {
      bubble: !kept && !refuted,
      cards: !kept && (!asked || asksForPlaces(last)),
      extras: !kept,
    });
  }
  return displays;
}

// 지금 질문의 답이 추천한 곳 가운데 카드로 그려진 것. 지역이나 날짜를 묻는 말풍선이 뜨면 카드는 가려진다.
export function cardsDrawn(
  replies: LatestExchange['replies'],
  answer: MapAnswer | null,
): MapAnswer['cards'] {
  const message = replies.find((m) => m.role === 'dami' && m.reply === answer?.reply);
  return answer && message && replyDisplays(replies).get(message)?.cards ? answer.cards : [];
}

// 말풍선 아래에 부품·변경 카드·버튼이 하나라도 그려지는지. 없으면 빈 자리의 간격도 두지 않는다.
export function hasExtras(
  message: DamiChatMessage,
  messages: DamiChatMessage[],
  { floating }: { floating: boolean },
): boolean {
  if (message.role === 'user') return false;
  if (message.role === 'dami') {
    const { reply, change } = message;
    const parts = reply.surface?.parts ?? [];
    if (parts.some((part) => part.kind !== 'PlaceCard') || change?.rows.some(isChangeRow)) {
      return true;
    }
    const isLatest = messages[latestReplyIndex(messages)] === message;
    return (
      floating &&
      isLatest &&
      reply.readyToPlan &&
      canPlanAt(reply) &&
      !reply.places.length &&
      !parts.length
    );
  }
  if (message === lastRetryBubble(messages)) return true;
  const isLast = message === messages.at(-1);
  return message.actions.some(({ kind }) =>
    kind === 'explore' || kind === 'login' ? true : kind !== 'retry' && isLast,
  );
}

export interface AnswerButton {
  label: string;
  primary: boolean;
  disabled?: boolean;
  action: { kind: 'addAll' | 'plan' | 'undo' } | StepButton['action'];
}

// 이보다 많으면 한꺼번에 담기보다 줄여 달라는 말을 먼저 권한다. 지도 핀이 이름을 숨기는 기준과 같다.
const MANY_PLACES = 7;

const regionNameOf = (regionId: string) => REGIONS.find((region) => region.id === regionId)?.name;

export function answerButtons(
  cards: MapAnswer['cards'],
  ctx: CardContext,
  {
    showPlan,
    undoLabel,
    step,
  }: { showPlan: boolean; undoLabel: string | null; step?: DamiStepName | null },
): AnswerButton[] {
  // 추천이 없는 장소 단계에도 버튼이 있어 카드보다 단계를 먼저 본다.
  const own = stepButtons(step, cards, ctx);
  if (own) return own;
  if (!cards.length) return [];
  const say = (label: string, primary = false): AnswerButton => ({
    label,
    primary,
    action: { kind: 'say', text: label },
  });
  if (isRegionChoice(cards, ctx)) return regionButtons(cards);
  if (isMixedRegionGroup(cards)) return [];

  const left = addableCount(cards, ctx);
  const allAdded = cards.every(({ content }) => cardActionState(content, ctx).added);
  const last: AnswerButton[] = undoLabel
    ? [{ label: undoLabel, primary: false, action: { kind: 'undo' } }]
    : showPlan
      ? [{ label: '이대로 일정 만들기', primary: allAdded, action: { kind: 'plan' } }]
      : [];
  if (cards.length === 1) return [say('다른 곳도 볼래'), ...last];
  if (left === 0) return last;

  const many = cards.length > MANY_PLACES;
  const addAll: AnswerButton = {
    label:
      left < cards.length
        ? `남은 ${left}곳 담기`
        : many
          ? `${left}곳 모두 담기`
          : '모두 바구니에 담기',
    primary: !many,
    action: { kind: 'addAll' },
  };
  return many ? [addAll, say('5곳만 골라 줘', true)] : [addAll, ...last];
}

// 지역만 바꾼 답은 장소 카드 아래 버튼 하나로 되돌리게 하고 변경 카드는 그리지 않는다.
export function regionUndoLabel(
  message: DamiReplyMessage,
  messages: DamiChatMessage[],
): string | null {
  const { reply, change } = message;
  if (change?.undo !== 'available' || !reply.places.length) return null;
  if (latestChange(messages)?.reply !== reply) return null;
  // 지역을 바꾸면 앞 지역의 바구니도 비워진다. 따로 바꾼 것이 아니라 같은 일이다.
  const emptied = (key: string) => key === 'basket' && change.after.basketItems.length === 0;
  const [row, ...others] = change.rows.filter((r) => isChangeRow(r) && !emptied(r.key));
  return row?.key === 'region' && !others.length ? `${withRo(row.before ?? '')} 되돌리기` : null;
}

// 되돌리기를 버튼으로 냈으면 같은 내용의 변경 카드는 뺀다. 버튼 자리가 모자라 되돌리기가 빠졌으면 카드를 남긴다.
export function withoutUndoTwice<T extends DamiChatMessage>(
  message: T,
  buttons: AnswerButton[],
): T {
  return message.role === 'dami' && buttons.some(({ action }) => action.kind === 'undo')
    ? { ...message, change: null }
    : message;
}

// 답의 장소에 딸린 버튼. 담이가 날짜나 동행을 묻고 있으면 그 부품만 남긴다.
export function replyButtons(
  message: DamiReplyMessage,
  cards: MapAnswer['cards'],
  messages: DamiChatMessage[],
  ctx: CardContext,
): AnswerButton[] {
  const asking = message.reply.surface?.parts.some(
    ({ kind }) => kind === 'DatePicker' || kind === 'CompanionPicker',
  );
  if (asking) return [];
  const { step } = message.reply;
  if (step) {
    if (messages[latestReplyIndex(messages)] !== message) return [];
    // 추천을 가린 답은 추천이 없는 답과 다르다.
    if (!cards.length && cardsOfReply(message.reply).length) return [];
  }
  return answerButtons(cards, ctx, {
    step,
    showPlan: replyLayout(message.reply).showBlockPlanButton,
    undoLabel: regionUndoLabel(message, messages),
  });
}

// 바구니가 비워지는 지역 변경을 확인하는 동안의 새 지역 이름. 아직 바꾸지 않았는데 바꿨다고 말하지 않게 한다.
export function movingRegionName(
  message: DamiChatMessage | undefined,
  chat: { pending: boolean; awaitingReply: boolean },
  ctx: CardContext,
): string | null {
  if (message?.role !== 'dami' || message.change) return null;
  if (!chat.pending || chat.awaitingReply || !ctx.hasBasketItems) return null;
  const region = message.reply.actions
    .find((action) => action.type === 'SET_REGION')
    ?.region?.toLowerCase();
  return region && region !== ctx.regionId ? (regionNameOf(region) ?? null) : null;
}

export interface Spoken {
  // 대화의 말풍선 수
  count: number;
  // 지금 화면에 떠 있는 담이 말. 답을 기다리거나 대화가 보이지 않으면 null.
  text: string | null;
}

// 새로 온 답이나 실패, 바뀐 말만 소리 내어 알린다. 모자란 것을 채워 물음이 사라지고 앞 답이 다시 보일 때는 알리지 않는다.
export function spokenAloud(before: Spoken, now: Spoken): string | null {
  if (now.text === null || now.count < before.count) return null;
  const isNew = before.text === null || now.count > before.count || now.text !== before.text;
  return isNew ? now.text : null;
}

export interface FoldedBar {
  mood: DamiMood;
  text: string;
  // 사진이 없는 곳은 분류 아이콘으로 그린다.
  photos: Pick<Content, 'imageUrl' | 'category'>[];
}

export function foldedBar({
  replies,
  answer,
  awaiting,
  typing = false,
  arrived = false,
}: {
  replies: LatestExchange['replies'];
  // 이 질문의 답이 추천한 곳. 지난 질문의 것이면 null을 준다.
  answer: MapAnswer | null;
  awaiting: boolean;
  // 질문을 쓰는 중. 옆에 사진이 붙어 자리가 좁다.
  typing?: boolean;
  // 간단 정보를 보는 동안 답이 왔다.
  arrived?: boolean;
}): FoldedBar {
  if (awaiting) return { mood: 'thinking', text: SEARCHING_TEXT, photos: [] };
  const last = replies.at(-1);
  if (!last) return { mood: 'neutral', text: '담이와 나눈 대화', photos: [] };
  const { mood, text } = last.role === 'dami' ? replyHeadline(last) : last;
  const said = { mood, text: text.replace(/\s*\n\s*/g, ' '), photos: [] };
  if (!answer || (last.role === 'dami-local' && mood !== 'thinking')) return said;

  const places = [...new Set([...answer.cards, ...answer.compared])];
  const count = places.length;
  const face = answer.reply.mood;
  if (arrived) return { mood: face, text: `${count}곳을 찾았어요. 눌러서 보기`, photos: [] };
  const pinned = answerPins(answer).length;
  if (typing || pinned === 0) {
    const photos = typing ? places.map(({ content }) => content) : [];
    return { mood: face, text: `추천한 ${count}곳`, photos };
  }
  return { mood: face, text: `추천한 ${pinned}곳을 지도에 표시했어요`, photos: [] };
}

export const MAX_BUBBLE_LINES = 4;

// 네 줄을 넘는 답의 앞부분. 마지막 줄 끝에 '더 보기'가 들어갈 자리를 비운다. 넘지 않으면 null.
export function clampLines(
  lines: { text: string; width: number }[],
  tailWidth: number,
): string | null {
  if (lines.length <= MAX_BUBBLE_LINES) return null;
  const head = lines.slice(0, MAX_BUBBLE_LINES - 1).map((line) => line.text);
  const last = lines[MAX_BUBBLE_LINES - 1];
  const text = last.text.trimEnd();
  // 말풍선 폭은 가장 긴 줄로 어림한다.
  const room = Math.max(0, Math.max(...lines.map((line) => line.width)) - tailWidth);
  const kept =
    last.width > room
      ? [...text].slice(0, Math.floor(([...text].length * room) / last.width))
      : text;
  return `${head.join('')}${[...kept].join('').trimEnd()}`;
}

// 어림으로 줄인 글이 그래도 네 줄을 넘으면 넘친 만큼 더 줄인다. 들어가면 null.
export function tightenClamp(short: string, lines: { text: string }[]): string | null {
  if (lines.length <= MAX_BUBBLE_LINES || !short) return null;
  const spilled = lines.slice(MAX_BUBBLE_LINES).map((line) => line.text);
  const kept = [...short].slice(0, -Math.max(1, [...spilled.join('').trim()].length));
  return kept.join('').trimEnd();
}

// 추천 카드를 넘길 때 멈추는 자리. 첫 카드는 왼쪽 여백에, 나머지는 화면 가운데에 온다.
export function carouselOffsets(count: number, step: number, lead: number): number[] {
  return Array.from({ length: count }, (_, index) =>
    Math.max(0, index * step - lead * +(index > 0)),
  );
}

export function nearestIndex(offsets: number[], x: number): number {
  let best = -1;
  offsets.forEach((offset, index) => {
    if (best < 0 || Math.abs(offset - x) < Math.abs(offsets[best] - x)) best = index;
  });
  return best;
}

// 고른 장소가 바뀌거나 숨겼던 카드가 다시 보일 때 어느 카드로 옮길지. front는 가운데에 있던 카드다.
// 추천이 아닌 곳을 보고 돌아오면 고른 장소가 풀려 있다. 넘겨 둔 카드가 가운데로 돌아오므로 그 장소를 다시 고른다.
export function carouselMove(selected: number, front: number, justShown: boolean) {
  const index = selected < 0 ? front : selected;
  return {
    index,
    scroll: justShown || index !== front,
    reselect: justShown && selected < 0 && front > 0,
  };
}
