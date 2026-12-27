import { describe, expect, it, vi } from 'vitest';
import type { DamiChatMessage } from '../../hooks/useDamiChat';
import type { Content } from '../../types/content';
import type { DamiReply, DamiStepName } from '../../types/dami';
import type { CardContext } from './damiCardRules';
import {
  basketCount,
  cardStepOf,
  DECIDE_TEXT,
  MORE_TEXT,
  placeStepButtons,
  replyStepButtons,
  replySuggestions,
  suggestionsBeside,
  swapText,
} from './stepButtons';

vi.mock('../../services/apiClient', () => ({ apiClient: {} }));

const card = (id: string, regionId = 'yeongju') => ({
  content: { id, regionId, name: `장소${id}` } as Content,
  reason: '',
});
const cards = (count: number) => Array.from({ length: count }, (_, i) => card(`p${i}`));
const ctx = (selectedIds: string[] = [], over: Partial<CardContext> = {}): CardContext => ({
  selectedIds,
  regionId: 'yeongju',
  hasBasketItems: selectedIds.length > 0,
  ...over,
});

const MORE = {
  label: '다른 곳도 볼래',
  primary: false,
  disabled: false,
  action: { kind: 'say', text: '다른 곳도 볼래' },
};
const decide = (label: string) => ({
  label,
  primary: true,
  disabled: false,
  action: { kind: 'decide' },
});
const ONE_MORE = {
  label: '한 곳 더 고르면 정할 수 있어요',
  primary: false,
  disabled: true,
  action: { kind: 'decide' },
};

describe('placeStepButtons', () => {
  it('보내는 말의 철자', () => {
    expect([DECIDE_TEXT, MORE_TEXT]).toEqual(['담은 곳으로 정할게', '다른 곳도 볼래']);
  });

  it.each([
    ['0곳, 추천 3곳', cards(3), ctx(), [decide('모두 담고 정하기'), MORE]],
    [
      '0곳, 추천 1곳',
      cards(1),
      ctx(),
      [{ ...decide('이곳 담기'), action: { kind: 'addOnly' } }, MORE],
    ],
    ['1곳, 추천 3곳', cards(3), ctx(['p0']), [ONE_MORE, MORE]],
    ['2곳, 담지 않은 추천 3곳', cards(3), ctx(['a', 'b']), [decide('고른 2곳으로 정하기'), MORE]],
    ['2곳, 추천 없음', [], ctx(['a', 'b']), [decide('고른 2곳으로 정하기'), MORE]],
    ['1곳, 추천 없음', [], ctx(['a']), [ONE_MORE, MORE]],
    ['0곳, 추천 없음', [], ctx(), [MORE]],
    [
      '다른 지역 2곳, 추천 3곳',
      cards(3),
      ctx(['a', 'b'], { regionId: 'hadong' }),
      [decide('모두 담고 정하기'), MORE],
    ],
    ['0곳, 두 지역이 섞임', [card('a'), card('b', 'hadong')], ctx(), []],
    // 섞인 추천에서 한 곳을 담으면 그곳의 지역으로 정해진다.
    ['1곳, 두 지역이 섞임', [card('b', 'hadong'), card('a')], ctx(['a']), [ONE_MORE, MORE]],
    [
      '2곳, 두 지역이 섞임',
      [card('b', 'hadong'), card('a')],
      ctx(['a', 'c']),
      [decide('고른 2곳으로 정하기'), MORE],
    ],
    ['0곳, 모두 없어진 곳', cards(2), ctx([], { goneIds: ['p0', 'p1'] }), [MORE]],
    [
      '0곳, 한 곳만 남음',
      cards(2),
      ctx([], { goneIds: ['p0'] }),
      [{ ...decide('이곳 담기'), action: { kind: 'addOnly' } }, MORE],
    ],
  ])('%s', (_name, list, context, expected) => {
    expect(placeStepButtons(list, context)).toEqual(expected);
  });
});

describe('basketCount', () => {
  it('추천한 지역이 다르면 담은 곳을 세지 않는다', () => {
    const contents = cards(2).map(({ content }) => content);
    expect(basketCount(contents, ctx(['a', 'b']))).toBe(2);
    expect(basketCount(contents, ctx(['a', 'b'], { regionId: 'hadong' }))).toBe(0);
    expect(basketCount([], ctx(['a']))).toBe(1);
    const mixed = [card('b', 'hadong'), card('a')].map(({ content }) => content);
    expect(basketCount(mixed, ctx(['a']))).toBe(1);
  });
});

const reply = (
  step: DamiStepName | null | undefined,
  places: DamiReply['places'] = [],
  suggestions: string[] = [],
): DamiReply => ({ step, places, suggestions, surface: null }) as unknown as DamiReply;
const labels = (r: DamiReply, c: CardContext) => replyStepButtons(r, c)?.map(({ label }) => label);

describe('replyStepButtons', () => {
  it('단계가 없거나 일정 단계면 지금 규칙을 따르도록 null을 준다', () => {
    expect(replyStepButtons(reply(null, cards(2)), ctx())).toBeNull();
    // 예전에 저장한 대화의 답에는 step이 아예 없다.
    expect(replyStepButtons(reply(undefined, cards(2)), ctx())).toBeNull();
    expect(replyStepButtons(reply('PLAN'), ctx(['a', 'b']))).toBeNull();
  });

  it('장소 단계는 추천이 없어도 버튼이 있고, 날짜와 휴무 단계에는 없다', () => {
    expect(labels(reply('PLACES', cards(2)), ctx())).toEqual([
      '모두 담고 정하기',
      '다른 곳도 볼래',
    ]);
    expect(labels(reply('PLACES'), ctx(['a', 'b']))).toEqual([
      '고른 2곳으로 정하기',
      '다른 곳도 볼래',
    ]);
    expect(labels(reply('DATE', cards(2)), ctx())).toEqual([]);
    expect(labels(reply('CLOSED', cards(2)), ctx(['a', 'b']))).toEqual([]);
  });

  it('지역을 고르기 전이면 지역 버튼을 준다', () => {
    const undecided = ctx([], { regionId: null });
    const mixed = [card('a'), card('b', 'hadong')];
    expect(labels(reply('REGION', mixed), undecided)).toEqual(['영주로 볼래', '하동']);
    expect(labels(reply('REGION', cards(2)), undecided)).toEqual(['영주로 볼래']);
    expect(labels(reply('REGION'), undecided)).toEqual([]);
    // 답이 온 뒤 카드의 ＋로 지역을 정했다.
    expect(labels(reply('REGION', cards(2)), ctx(['p0']))).toEqual([
      '한 곳 더 고르면 정할 수 있어요',
      '다른 곳도 볼래',
    ]);
  });
});

describe('cardStepOf', () => {
  const user: DamiChatMessage = { role: 'user', text: '질문' };
  const said = (r: DamiReply): DamiChatMessage => ({ role: 'dami', reply: r, change: null });
  const closed = reply('CLOSED', cards(2));
  const basket = ctx(['a', 'b']);
  const past = { step: null, blocked: true };

  it('마지막 답의 카드에만 단계를 넘기고, 지난 휴무 답의 카드는 막는다', () => {
    expect(cardStepOf(closed, [user, said(closed)], basket)).toEqual({
      step: 'CLOSED',
      blocked: false,
    });
    // 답을 기다리는 중
    expect(cardStepOf(closed, [said(closed), user], basket)).toEqual(past);
    expect(cardStepOf(closed, [said(closed), user, said(reply('PLAN'))], basket)).toEqual(past);
  });

  it('바구니에 이 답의 추천만 있으면 바꿀 곳이 없어 그냥 담게 한다', () => {
    const at = (selectedIds: string[]) =>
      cardStepOf(closed, [user, said(closed)], ctx(selectedIds)).step;
    expect(at([])).toBeNull();
    expect(at(['p0'])).toBeNull();
    expect(at(['p0', 'a'])).toBe('CLOSED');
  });

  it('다른 단계와 단계가 없는 지난 답은 막지 않는다', () => {
    for (const step of [null, undefined, 'PLACES'] as const) {
      const old = reply(step, cards(2));
      expect(cardStepOf(old, [said(old), user], basket)).toEqual({ step: null, blocked: false });
    }
    const old = reply(undefined, cards(2));
    expect(cardStepOf(old, [said(old)], basket)).toEqual({ step: null, blocked: false });
  });

  it('바구니가 비었거나 다른 지역이면 바꿀 곳이 없어 그냥 담게 한다', () => {
    const add = { step: null, blocked: false };
    expect(cardStepOf(closed, [said(closed)], ctx())).toEqual(add);
    expect(cardStepOf(closed, [said(closed)], ctx(['a'], { regionId: 'hadong' }))).toEqual(add);
  });
});

describe('swapText', () => {
  it('받침에 맞는 조사를 붙인다', () => {
    expect(swapText('선비촌')).toBe('선비촌으로 바꿔 줘');
    expect(swapText('부석사')).toBe('부석사로 바꿔 줘');
    expect(swapText('무섬마을')).toBe('무섬마을로 바꿔 줘');
  });
});

describe('suggestionsBeside', () => {
  const buttons = placeStepButtons(cards(2), ctx());
  const parking = '주차 편한 곳만';

  it('버튼과 겹치는 칩을 하나만 와도 뺀다', () => {
    expect(suggestionsBeside(['이걸로 정할게', '다른 곳도 볼래', parking], buttons)).toEqual([
      parking,
    ]);
    expect(suggestionsBeside(['다른 곳도 볼래', parking], buttons)).toEqual([parking]);
  });

  it('버튼이 없으면 그대로 둔다', () => {
    const chips = ['다른 곳도 볼래', parking];
    expect(suggestionsBeside(chips, [])).toBe(chips);
  });

  it('장소 단계의 답에서만 뺀다', () => {
    const chips = ['이걸로 정할게', '다른 곳도 볼래', parking];
    expect(replySuggestions(reply('PLACES', cards(2), chips), ctx())).toEqual([parking]);
    expect(replySuggestions(reply(null, cards(2), chips), ctx())).toEqual(chips);
    const swap = ['비슷한 곳으로 바꿔 줘', '날짜를 바꿀래', '그대로 둘래'];
    expect(replySuggestions(reply('CLOSED', cards(2), swap), ctx())).toEqual(swap);
    const mixed = [card('a'), card('b', 'hadong')];
    // 지역 버튼과 같은 말은 빼고, 보여 주지 않은 지역은 남긴다.
    const regions = ['영주로 볼래', '하동으로 갈래요', '예천으로 볼래', '하동은 뭐가 좋아?'];
    expect(replySuggestions(reply('REGION', mixed, regions), ctx([], { regionId: null }))).toEqual([
      '예천으로 볼래',
      '하동은 뭐가 좋아?',
    ]);
    expect(replySuggestions(reply('PLACES', mixed, ['다른 곳도 볼래']), ctx())).toEqual([
      '다른 곳도 볼래',
    ]);
  });
});
