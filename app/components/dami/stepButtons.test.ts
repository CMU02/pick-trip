import { describe, expect, it, vi } from 'vitest';
import type { Content } from '../../types/content';
import type { DamiReply, DamiStepName } from '../../types/dami';
import type { CardContext } from './damiCardRules';
import {
  basketCount,
  DECIDE_TEXT,
  MORE_TEXT,
  placeStepButtons,
  replyStepButtons,
  replySuggestions,
  suggestionsBeside,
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
    expect(replySuggestions(reply('PLACES', mixed, ['다른 곳도 볼래']), ctx())).toEqual([
      '다른 곳도 볼래',
    ]);
  });
});
