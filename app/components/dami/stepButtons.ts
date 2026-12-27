import { REGIONS } from '../../constants/regions';
import type { DamiChatMessage } from '../../hooks/useDamiChat';
import type { Content } from '../../types/content';
import type { DamiReply, DamiStepName } from '../../types/dami';
import { isChangeRow } from '../../utils/damiChanges';
import { latestReplyIndex } from '../../utils/damiConditions';
import { withRo } from '../../utils/josa';
import { mapAnswerOf } from '../../utils/mapAnswer';
import { canPlanAt } from './a2ui/surfaceRules';
import { type CardContext, cardActionState, isMixedRegionGroup, planAdd } from './damiCardRules';

// 서버가 정한 단계에 맞는 버튼을 고른다. 지도 홈·대시보드·대화 탭이 함께 쓴다.

export const DECIDE_TEXT = '담은 곳으로 정할게';
export const MORE_TEXT = '다른 곳도 볼래';
export const SWAP_LABEL = '이곳으로 바꾸기';
export const swapText = (name: string) => `${withRo(name)} 바꿔 줘`;
// 버튼이 없는 웹과 예전 앱을 위해 서버가 함께 보내는 칩의 말
const SAME_AS_BUTTONS = ['이걸로 정할게', MORE_TEXT];
// 서버가 일정을 만들 수 있다고 보는 최소 장소 수
export const MIN_PLACES = 2;

export interface StepButton {
  label: string;
  primary: boolean;
  disabled: boolean;
  action: { kind: 'decide' } | { kind: 'addOnly' } | { kind: 'say'; text: string };
}

type Cards = { content: Content }[];

const say = (label: string, text = label, primary = false): StepButton => ({
  label,
  primary,
  disabled: false,
  action: { kind: 'say', text },
});

const regionNameOf = (regionId: string) => REGIONS.find((region) => region.id === regionId)?.name;

// 지역을 정하기 전에 여러 지역을 함께 보여 준 답. 담기 대신 지역부터 고르게 한다.
export const isRegionChoice = (cards: Cards, ctx: CardContext) =>
  ctx.regionId === null && isMixedRegionGroup(cards);

export function regionButtons(cards: Cards): StepButton[] {
  const names = new Set(cards.flatMap(({ content }) => regionNameOf(content.regionId) ?? []));
  return [...names].map((name, index) => {
    const text = `${withRo(name)} 볼래`;
    return say(index === 0 ? text : name, text, index === 0);
  });
}

// 추천한 지역에 담은 곳의 수. 지역이 다르면 담을 때 바구니가 비워지므로 0곳으로 센다.
// 여러 지역이 섞인 추천에 지금 지역이 있으면 담은 곳을 그대로 센다.
export function basketCount(contents: Content[], ctx: CardContext): number {
  if (contents.some(({ regionId }) => regionId === ctx.regionId)) return ctx.selectedIds.length;
  return contents.some((content) => cardActionState(content, ctx).showAdd)
    ? 0
    : ctx.selectedIds.length;
}

// 장소 단계의 버튼. 여러 지역이 섞인 추천은 한 번에 담을 수 없어, 한 곳을 담아 지역을 정하기 전에는 버튼이 없다.
export function placeStepButtons(cards: Cards, ctx: CardContext): StepButton[] {
  const contents = cards.map(({ content }) => content);
  const count = basketCount(contents, ctx);
  if (!count && isMixedRegionGroup(cards)) return [];
  const more = say(MORE_TEXT);
  const main = (label: string, kind: 'decide' | 'addOnly', disabled = false): StepButton[] => [
    { label, primary: !disabled, disabled, action: { kind } },
    more,
  ];
  if (count >= MIN_PLACES) return main(`고른 ${count}곳으로 정하기`, 'decide');
  if (count > 0) return main('한 곳 더 고르면 정할 수 있어요', 'decide', true);
  const { wanted } = planAdd(contents, ctx);
  if (wanted === 0) return [more];
  return wanted === 1 ? main('이곳 담기', 'addOnly') : main('모두 담고 정하기', 'decide');
}

// null이면 단계 없이 고르던 지금 규칙을 따른다. 예전에 저장한 대화의 답에는 step이 아예 없다.
export function stepButtons(
  step: DamiStepName | null | undefined,
  cards: Cards,
  ctx: CardContext,
): StepButton[] | null {
  if (!step || step === 'PLAN') return null;
  if (step !== 'REGION' && step !== 'PLACES') return [];
  if (isRegionChoice(cards, ctx)) return regionButtons(cards);
  if (step === 'PLACES') return placeStepButtons(cards, ctx);
  if (!cards.length) return [];
  // 답이 온 뒤 카드를 담아 지역이 정해졌으면 이어서 장소를 고르게 한다.
  return ctx.regionId === null ? regionButtons(cards) : placeStepButtons(cards, ctx);
}

export const cardsOfReply = (reply: DamiReply) => mapAnswerOf(reply)?.cards ?? [];

export const replyStepButtons = (reply: DamiReply, ctx: CardContext) =>
  stepButtons(reply.step, cardsOfReply(reply), ctx);

// 답의 카드에 넘길 단계(cardAddMode)와 카드를 막을지. 질문을 보내면 그 앞의 답은 지난 답이 된다.
export function cardStepOf(
  reply: DamiReply,
  messages: DamiChatMessage[],
  ctx: CardContext,
): { step: DamiStepName | null; blocked: boolean } {
  const latest = messages[latestReplyIndex(messages)];
  if (latest?.role !== 'dami' || latest.reply !== reply) {
    return { step: null, blocked: reply.step === 'CLOSED' };
  }
  // 바구니를 비웠거나 지역을 옮긴 뒤 다시 연 대화에는 바꿀 곳이 없어 그냥 담게 한다.
  // 이 답의 추천만 담겨 있어도 쉬는 곳은 바구니에 없는 것이다.
  const cards = cardsOfReply(reply).map(({ content }) => content);
  const swappable =
    cards.some(({ regionId }) => regionId === ctx.regionId) &&
    ctx.selectedIds.some((id) => !cards.some((card) => card.id === id));
  const step = reply.step === 'CLOSED' && !swappable ? null : (reply.step ?? null);
  return { step, blocked: false };
}

// 버튼 줄과 뜻이 겹치는 서버 칩을 뺀다. 버튼이 없으면 그 칩이 다음으로 가는 길이라 남긴다.
export const suggestionsBeside = (suggestions: string[], buttons: StepButton[]): string[] =>
  buttons.length ? suggestions.filter((text) => !SAME_AS_BUTTONS.includes(text)) : suggestions;

// 답을 기다리느라 버튼이 사라진 동안에도 겹치는 칩이 되살아나지 않게, 그려진 버튼이 아니라 답으로 정한다.
export function replySuggestions(reply: DamiReply, ctx: CardContext): string[] {
  const { step, suggestions } = reply;
  if (step === 'PLACES') {
    return suggestionsBeside(suggestions, replyStepButtons(reply, ctx) ?? []);
  }
  if (step !== 'REGION') return suggestions;
  // '영주로 볼래'·'하동으로 갈래요'는 지역 버튼과 같은 말이다.
  const regions = cardsOfReply(reply).flatMap(
    ({ content }) => regionNameOf(content.regionId) ?? [],
  );
  return suggestions.filter((text) => !regions.some((name) => text.startsWith(withRo(name))));
}

// 답 아래에 '이대로 일정 만들기'를 따로 둘지. 장소 카드가 있으면 그 버튼 줄이 맡는다.
export function showsReadyPlan(
  message: Extract<DamiChatMessage, { role: 'dami' }>,
  messages: DamiChatMessage[],
  { floating }: { floating: boolean },
): boolean {
  const { reply, change } = message;
  const parts = reply.surface?.parts ?? [];
  if (!reply.readyToPlan || reply.places.length) return false;
  if (messages[latestReplyIndex(messages)] !== message) return false;
  // 일정 단계에는 담이가 버튼 부품을 빠뜨려도 다음으로 갈 수 있어야 한다.
  if (reply.step === 'PLAN') {
    return !parts.some(({ kind }) => kind === 'PrimaryButton' || kind === 'PlaceCard');
  }
  return floating && canPlanAt(reply) && !parts.length && !change?.rows.some(isChangeRow);
}
