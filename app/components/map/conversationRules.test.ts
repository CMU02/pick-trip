import { describe, expect, it, vi } from 'vitest';
import { type DamiChange, type DamiChatMessage, missingBubble } from '../../hooks/useDamiChat';
import type { Content } from '../../types/content';
import type { DamiAction, DamiMood, DamiReply, DamiStepName } from '../../types/dami';
import type { DamiPart } from '../../types/damiSurface';
import { type MapAnswer, mapAnswerOf } from '../../utils/mapAnswer';
import { showsReadyPlan } from '../dami/stepButtons';
import {
  answerButtons,
  cardsDrawn,
  carouselMove,
  carouselOffsets,
  clampLines,
  foldedBar,
  hasExtras,
  isRegionChoice,
  movingRegionName,
  nearestIndex,
  regionUndoLabel,
  replyButtons,
  replyDisplays,
  spokenAloud,
  tightenClamp,
  withoutUndoTwice,
} from './conversationRules';

// biome-ignore lint/style/useNamingConvention: react-native의 export 이름 그대로다
vi.mock('react-native', () => ({ Alert: { alert: vi.fn() } }));
vi.mock('../../contexts/AppStateContext', () => ({ useAppState: vi.fn() }));
vi.mock('../../services/apiClient', () => ({ apiClient: {} }));
vi.mock('../../services/deviceId', () => ({ getDeviceId: async () => 'dev-1' }));

type Reply = Extract<DamiChatMessage, { role: 'dami' }>;
type Local = Extract<DamiChatMessage, { role: 'dami-local' }>;

const place = (id: string, regionId = 'hadong', latitude = 35.2) => ({
  content: {
    id,
    regionId,
    name: `장소${id}`,
    imageUrl: `${id}.jpg`,
    latitude,
    longitude: latitude && 127.7,
  } as Content,
  reason: '',
});
const places = (count: number) => Array.from({ length: count }, (_, i) => place(`p${i}`));

const dami = (over: Partial<DamiReply> = {}, change: DamiChange | null = null): Reply => ({
  role: 'dami',
  reply: {
    text: '골랐어요.',
    mood: 'happy',
    places: [],
    actions: [],
    suggestions: [],
    missing: [],
    readyToPlan: false,
    conditions: [],
    step: null,
    companionNote: null,
    surface: null,
    ...over,
  },
  change,
});
const local = (mood: DamiMood, actions: Local['actions'] = []): Local => ({
  role: 'dami-local',
  mood,
  text: `앱 ${mood}`,
  actions,
});
const user: DamiChatMessage = { role: 'user', text: '질문' };
const withParts = (...parts: DamiPart[]): Partial<DamiReply> => ({
  surface: {
    surfaceId: 's',
    parts,
    places: {},
    compareFacts: {},
    trip: { startDate: null, nights: null, companion: null, travelModes: [] },
  },
});
const datePicker: DamiPart = { kind: 'DatePicker', id: 'd' };
const change = (
  rows: { key: string; before: string | null }[],
  undo: DamiChange['undo'] = 'available',
) =>
  ({
    undo,
    rows: rows.map((row) => ({ ...row, label: row.key, after: '이후', reason: null })),
  }) as DamiChange;

const ctx = {
  selectedIds: [] as string[],
  regionId: 'hadong' as string | null,
  hasBasketItems: false,
};
const plan = { showPlan: true, undoLabel: null };
const cardsOf = (list: DamiReply['places']) =>
  mapAnswerOf(dami({ places: list }).reply)?.cards ?? [];
const labels = (buttons: { label: string; primary: boolean }[]) =>
  buttons.map(({ label, primary }) => (primary ? `*${label}` : label));

describe('cardsDrawn', () => {
  const answer = dami({ places: places(2) });
  const shown = mapAnswerOf(answer.reply);

  it('카드가 그려진 답의 추천만 돌려준다', () => {
    expect(cardsDrawn([answer], shown)).toHaveLength(2);
    expect(cardsDrawn([dami()], shown)).toEqual([]);
    expect(cardsDrawn([answer], null)).toEqual([]);
  });

  it('모자란 것을 묻는 동안에는 가려진 카드를 세지 않는다', () => {
    const { reply, change } = answer;
    const replies = [{ role: 'dami' as const, reply, change }, local('thinking')];
    expect(cardsDrawn(replies, shown)).toEqual([]);
  });
});

describe('replyDisplays', () => {
  const show = (...messages: DamiChatMessage[]) => {
    const displays = replyDisplays(messages);
    return messages.map((message) => displays.get(message));
  };

  it('혼자 온 답은 모두 보인다', () => {
    expect(show(user, dami())).toEqual([undefined, { bubble: true, cards: true, extras: true }]);
  });

  it('모자란 것을 물으면 앞 답은 말과 부품만 남고 카드는 접힌다', () => {
    const [reply] = show(dami({ places: places(2) }), local('thinking'));
    expect(reply).toEqual({ bubble: true, cards: false, extras: true });
  });

  it('장소를 묻는 동안에는 추천 카드를 가리지 않고, 날짜를 물으면 가린다', () => {
    const answer = dami({ places: places(2) });
    const asking = missingBubble(['PLACES', 'TRIP_DATE'], answer.reply);
    expect(show(answer, asking)[0]).toEqual({ bubble: true, cards: true, extras: true });
    // 추천한 곳을 한 번에 담을 수 없어 버튼이 없는 물음도 같다.
    expect(show(answer, missingBubble(['PLACES'], null))[0]?.cards).toBe(true);
    expect(show(answer, missingBubble(['TRIP_DATE'], answer.reply))[0]?.cards).toBe(false);
    expect(cardsDrawn([answer, asking], mapAnswerOf(answer.reply))).toHaveLength(2);
  });

  it('모자란 것을 두 번 물으면 마지막 것만 남는다', () => {
    const [, first, second] = show(dami(), local('thinking'), local('thinking'));
    expect(first?.bubble).toBe(false);
    expect(second?.bubble).toBe(true);
  });

  it('지역을 그대로 두면 바꿨다고 한 앞 답은 뒤에 다른 말이 와도 숨긴다', () => {
    const hidden = { bubble: false, cards: false, extras: false };
    expect(show(dami({ places: places(2) }), local('neutral'))[0]).toEqual(hidden);
    expect(show(dami(), local('neutral'), local('thinking'))[0]).toEqual(hidden);
  });

  it('실패가 이어지면 말뿐인 답만 숨기고 보여 줄 것이 있는 답은 남긴다', () => {
    expect(show(dami(), local('sad'))[0]?.bubble).toBe(false);
    expect(show(dami({ places: places(1) }), local('sad'))[0]).toEqual({
      bubble: true,
      cards: true,
      extras: true,
    });
  });

  it('다음 질문의 말풍선은 앞 답에 영향을 주지 않는다', () => {
    expect(show(dami(), user, local('neutral'))[0]?.bubble).toBe(true);
  });
});

describe('hasExtras', () => {
  const floating = { floating: true };

  it('장소 카드 말고 부품이나 바뀐 행이 있을 때만 true다', () => {
    const text = dami();
    const cards = dami(withParts({ kind: 'PlaceCard', id: 'c', placeIds: [] }));
    const date = dami(withParts(datePicker));
    const first = dami({}, change([{ key: 'tripDate', before: null }]));
    const changed = dami({}, change([{ key: 'tripDate', before: '1박 2일' }]));
    expect(hasExtras(text, [text], floating)).toBe(false);
    expect(hasExtras(cards, [cards], floating)).toBe(false);
    expect(hasExtras(date, [date], floating)).toBe(true);
    expect(hasExtras(first, [first], floating)).toBe(false);
    expect(hasExtras(changed, [changed], floating)).toBe(true);
  });

  it('조건이 다 찼다는 답은 지도 위 마지막 답일 때만 버튼이 붙는다', () => {
    const ready = dami({ readyToPlan: true });
    expect(hasExtras(ready, [ready], floating)).toBe(true);
    expect(hasExtras(ready, [ready], { floating: false })).toBe(false);
    expect(hasExtras(ready, [ready, user], floating)).toBe(false);
  });

  it('단계가 있으면 일정 단계에서만 일정 만들기가 붙는다', () => {
    const at = (step: DamiStepName) => {
      const ready = dami({ readyToPlan: true, step });
      return hasExtras(ready, [ready], floating);
    };
    expect(at('PLAN')).toBe(true);
    expect(at('PLACES')).toBe(false);
    expect(at('DATE')).toBe(false);
  });

  it('일정 단계의 마지막 답에는 부품이 빠져도 일정 만들기가 붙는다', () => {
    const at = (over: Partial<DamiReply>, changed: DamiChange | null = null) => {
      const message = dami({ readyToPlan: true, step: 'PLAN', ...over }, changed);
      return showsReadyPlan(message, [message], { floating: false });
    };
    const preview: DamiPart = { kind: 'PlanPreview', id: 'v' };
    const button: DamiPart = { kind: 'PrimaryButton', id: 'b' };
    expect(at({})).toBe(true);
    expect(at(withParts(preview))).toBe(true);
    expect(at({}, change([{ key: 'basket', before: '2곳' }]))).toBe(true);
    expect(at(withParts(preview, button))).toBe(false);
    expect(at({ places: places(2) })).toBe(false);
    expect(at({ readyToPlan: false })).toBe(false);
    expect(at({ step: null })).toBe(false);
    const ready = dami({ readyToPlan: true, step: 'PLAN' });
    expect(showsReadyPlan(ready, [ready, user], { floating: false })).toBe(false);
    expect(hasExtras(ready, [ready], { floating: false })).toBe(true);
  });

  it('앱이 한 말은 지금 누를 수 있는 버튼이 있을 때만 true다', () => {
    const retry = local('sad', [{ kind: 'retry', text: '질문' }]);
    const basket = local('sad', [{ kind: 'basket' }]);
    expect(hasExtras(retry, [user, retry], floating)).toBe(true);
    expect(hasExtras(retry, [retry, user], floating)).toBe(false);
    expect(hasExtras(basket, [basket], floating)).toBe(true);
    expect(hasExtras(basket, [basket, user], floating)).toBe(false);
    expect(hasExtras(local('neutral'), [], floating)).toBe(false);
  });
});

describe('answerButtons', () => {
  it('담은 만큼 버튼이 바뀐다', () => {
    const cards = cardsOf(places(3));
    const at = (...selectedIds: string[]) =>
      labels(answerButtons(cards, { ...ctx, selectedIds }, plan));
    expect(at()).toEqual(['*모두 바구니에 담기', '이대로 일정 만들기']);
    expect(at('p0')).toEqual(['*남은 2곳 담기', '이대로 일정 만들기']);
    expect(at('p0', 'p1', 'p2')).toEqual(['*이대로 일정 만들기']);
  });

  it('한 곳이면 다른 곳을 더 볼지 묻는다', () => {
    expect(labels(answerButtons(cardsOf(places(1)), ctx, plan))).toEqual([
      '다른 곳도 볼래',
      '이대로 일정 만들기',
    ]);
  });

  it('7곳을 넘으면 줄여 달라는 말을 먼저 권한다', () => {
    expect(labels(answerButtons(cardsOf(places(7)), ctx, plan))[0]).toBe('*모두 바구니에 담기');
    expect(labels(answerButtons(cardsOf(places(12)), ctx, plan))).toEqual([
      '12곳 모두 담기',
      '*5곳만 골라 줘',
    ]);
  });

  it('지역을 정하기 전 여러 지역이면 지역을 고르게 하고, 정한 뒤면 버튼이 없다', () => {
    const cards = cardsOf([place('a'), place('b', 'yeongju'), place('c')]);
    const undecided = { ...ctx, regionId: null };
    const buttons = answerButtons(cards, undecided, plan);
    expect(isRegionChoice(cards, undecided)).toBe(true);
    expect(labels(buttons)).toEqual(['*하동으로 볼래', '영주']);
    expect(buttons[1].action).toEqual({ kind: 'say', text: '영주로 볼래' });
    expect(isRegionChoice(cards, ctx)).toBe(false);
    expect(answerButtons(cards, ctx, plan)).toEqual([]);
  });

  it('장소가 없거나 주버튼 부품이 일정을 맡으면 버튼을 겹쳐 내지 않는다', () => {
    expect(answerButtons([], ctx, plan)).toEqual([]);
    expect(labels(answerButtons(cardsOf(places(2)), ctx, { ...plan, showPlan: false }))).toEqual([
      '*모두 바구니에 담기',
    ]);
  });
});

describe('answerButtons의 단계', () => {
  const at = (step: DamiStepName | null, cards: MapAnswer['cards'], over: object = {}) =>
    labels(answerButtons(cards, { ...ctx, ...over }, { ...plan, step }));

  it('장소 단계는 정하기와 더 보기를, 일정 단계와 예전 서버는 지금 버튼을 낸다', () => {
    const cards = cardsOf(places(3));
    expect(at('PLACES', cards)).toEqual(['*모두 담고 정하기', '다른 곳도 볼래']);
    expect(at('PLACES', cards, { selectedIds: ['p0'] })).toEqual([
      '한 곳 더 고르면 정할 수 있어요',
      '다른 곳도 볼래',
    ]);
    expect(at(null, cards)).toEqual(['*모두 바구니에 담기', '이대로 일정 만들기']);
    expect(at('PLAN', cards)).toEqual(['*모두 바구니에 담기', '이대로 일정 만들기']);
  });

  it('추천이 없는 장소 단계에도 버튼이 있다', () => {
    expect(at('PLACES', [], { selectedIds: ['a', 'b'] })).toEqual([
      '*고른 2곳으로 정하기',
      '다른 곳도 볼래',
    ]);
  });

  it('지역을 고르는 답은 지금의 지역 버튼을, 날짜와 휴무 단계는 아무것도 내지 않는다', () => {
    const mixed = cardsOf([place('a'), place('b', 'yeongju')]);
    expect(at('REGION', mixed, { regionId: null })).toEqual(['*하동으로 볼래', '영주']);
    expect(at('DATE', cardsOf(places(2)))).toEqual([]);
    expect(at('CLOSED', cardsOf(places(2)))).toEqual([]);
  });
});

describe('replyButtons', () => {
  it('장소 단계의 버튼은 마지막 답에만 있다', () => {
    const message = dami({ step: 'PLACES', places: places(2) });
    const cards = cardsOf(places(2));
    expect(replyButtons(message, cards, [message], ctx)).toHaveLength(2);
    expect(replyButtons(message, cards, [message, user], ctx)).toEqual([]);
  });

  it('추천을 가린 답에는 추천이 없는 답의 버튼을 내지 않는다', () => {
    const message = dami({ step: 'PLACES', places: places(2) });
    expect(replyButtons(message, [], [message], { ...ctx, selectedIds: ['a', 'b'] })).toEqual([]);
    const bare = dami({ step: 'PLACES' });
    expect(replyButtons(bare, [], [bare], ctx)).toHaveLength(1);
  });

  it('지역을 바꾼 장소 단계의 답은 되돌리기를 변경 카드에 남긴다', () => {
    const moved = dami(
      { step: 'PLACES', places: places(2) },
      change([{ key: 'region', before: '영주' }]),
    );
    const buttons = replyButtons(moved, cardsOf(places(2)), [moved], ctx);
    expect(labels(buttons)).toEqual(['*모두 담고 정하기', '다른 곳도 볼래']);
    expect(withoutUndoTwice(moved, buttons)).toBe(moved);
  });

  it('담이가 날짜를 묻는 답에는 담기 버튼을 내지 않는다', () => {
    const message = dami({ places: places(2), ...withParts(datePicker) });
    expect(replyButtons(message, cardsOf(places(2)), [message], ctx)).toEqual([]);
  });

  it('지역만 바꾼 답은 일정 만들기 대신 되돌리기를 낸다', () => {
    const moved = dami({ places: places(2) }, change([{ key: 'region', before: '하동' }]));
    expect(labels(replyButtons(moved, cardsOf(places(2)), [moved], ctx))).toEqual([
      '*모두 바구니에 담기',
      '하동으로 되돌리기',
    ]);
  });
});

describe('withoutUndoTwice', () => {
  const moved = (count: number) => {
    const message = dami(
      { places: places(count) },
      change([
        { key: 'region', before: '하동' },
        { key: 'basket', before: '4곳' },
      ]),
    );
    const emptied = {
      ...message,
      change: { ...message.change, after: { basketItems: [] } } as unknown as DamiChange,
    };
    const buttons = replyButtons(emptied, cardsOf(places(count)), [emptied], ctx);
    return { buttons, shown: withoutUndoTwice(emptied, buttons) };
  };

  it.each([3, 7, 8, 12])('지역을 바꾼 답이 %i곳이어도 되돌리기는 한 군데에 있다', (count) => {
    const { buttons, shown } = moved(count);
    const inButtons = buttons.some(({ action }) => action.kind === 'undo');
    expect(inButtons).toBe(count <= 7);
    expect(shown.change === null).toBe(inButtons);
  });
});

describe('spokenAloud', () => {
  it('기다리던 답이나 이어진 말, 바뀐 말을 읽는다', () => {
    expect(spokenAloud({ count: 1, text: null }, { count: 2, text: '골랐어요.' })).toBe(
      '골랐어요.',
    );
    expect(spokenAloud({ count: 2, text: '가' }, { count: 3, text: '나' })).toBe('나');
    expect(spokenAloud({ count: 2, text: '가' }, { count: 2, text: '나' })).toBe('나');
    // 다시 보내기가 또 실패하면 말풍선 수와 글이 같다.
    expect(spokenAloud({ count: 2, text: null }, { count: 2, text: '실패' })).toBe('실패');
  });

  it('기다리는 중이거나 같은 말이거나 앞 답으로 돌아왔으면 읽지 않는다', () => {
    expect(spokenAloud({ count: 1, text: '가' }, { count: 2, text: null })).toBeNull();
    expect(spokenAloud({ count: 2, text: '가' }, { count: 2, text: '가' })).toBeNull();
    expect(spokenAloud({ count: 3, text: '물음' }, { count: 2, text: '가' })).toBeNull();
  });
});

describe('regionUndoLabel', () => {
  const region = { key: 'region', before: '하동' };

  it('다른 것도 바꿨거나 되돌릴 수 없으면 null이다', () => {
    const only = dami({ places: places(2) }, change([region, { key: 'companion', before: null }]));
    const both = dami(
      { places: places(2) },
      change([region, { key: 'companion', before: '혼자' }]),
    );
    const undone = dami({ places: places(2) }, change([region], 'undone'));
    expect(regionUndoLabel(only, [only])).toBe('하동으로 되돌리기');
    expect(regionUndoLabel(both, [both])).toBeNull();
    expect(regionUndoLabel(undone, [undone])).toBeNull();
  });

  it('지역이 바뀌며 바구니가 빈 것은 따로 바꾼 것으로 보지 않는다', () => {
    const rows = [region, { key: 'basket', before: '4곳' }];
    const moved = (basketItems: object[]) =>
      dami({ places: places(2) }, {
        ...change(rows),
        after: { basketItems },
      } as unknown as DamiChange);
    const emptied = moved([]);
    const refilled = moved([{}]);
    expect(regionUndoLabel(emptied, [emptied])).toBe('하동으로 되돌리기');
    expect(regionUndoLabel(refilled, [refilled])).toBeNull();
  });

  it('새로 물은 뒤면 null이다', () => {
    const only = dami({ places: places(2) }, change([region]));
    expect(regionUndoLabel(only, [only, user])).toBeNull();
  });
});

describe('movingRegionName', () => {
  const message = dami({ actions: [{ type: 'SET_REGION', region: 'YEONGJU' } as DamiAction] });
  const asking = { pending: true, awaitingReply: false };
  const full = { ...ctx, hasBasketItems: true };

  it('바구니가 찬 채 다른 지역으로 바꾸는 중에만 지역 이름을 준다', () => {
    expect(movingRegionName(message, asking, full)).toBe('영주');
    expect(movingRegionName(message, asking, ctx)).toBeNull();
    expect(movingRegionName(message, asking, { ...full, regionId: 'yeongju' })).toBeNull();
    expect(movingRegionName(message, { ...asking, pending: false }, full)).toBeNull();
    expect(movingRegionName(message, { ...asking, awaitingReply: true }, full)).toBeNull();
    expect(movingRegionName(local('neutral'), asking, full)).toBeNull();
  });
});

describe('foldedBar', () => {
  const reply = dami({ places: [place('a'), place('b'), place('c', 'hadong', 0)] });
  const answer = mapAnswerOf(reply.reply);
  const base = { replies: [reply], answer, awaiting: false };

  it('상태마다 다른 말을 보여 준다', () => {
    expect(foldedBar({ ...base, awaiting: true })).toMatchObject({
      mood: 'thinking',
      text: '지도에서 찾고 있어요',
    });
    // 위치를 모르는 곳은 지도에 없다.
    expect(foldedBar(base).text).toBe('추천한 2곳을 지도에 표시했어요');
    expect(foldedBar({ ...base, arrived: true }).text).toBe('3곳을 찾았어요. 눌러서 보기');
    // 사진이 없는 곳도 분류 아이콘을 그릴 수 있게 장소를 통째로 준다.
    expect(foldedBar({ ...base, typing: true })).toEqual({
      mood: 'happy',
      text: '추천한 3곳',
      photos: reply.reply.places.map(({ content }) => content),
    });
    expect(foldedBar({ replies: [], answer: null, awaiting: false }).text).toBe('담이와 나눈 대화');
  });

  it('장소가 없으면 담이 말을, 실패하면 실패 문구를 한 줄로 보여 준다', () => {
    const talk = dami({ text: '안녕하세요.\n담이예요.' });
    expect(foldedBar({ replies: [talk], answer: null, awaiting: false }).text).toBe(
      '안녕하세요. 담이예요.',
    );
    expect(foldedBar({ ...base, replies: [reply, local('sad')], arrived: true })).toMatchObject({
      mood: 'sad',
      text: '앱 sad',
    });
    expect(foldedBar({ ...base, replies: [reply, local('thinking')] }).text).toContain('추천한');
  });
});

describe('clampLines', () => {
  const line = (text: string, width = 200) => ({ text, width });

  it('네 줄까지는 줄이지 않는다', () => {
    expect(
      clampLines(
        ['a', 'b', 'c', 'd'].map((t) => line(t)),
        75,
      ),
    ).toBeNull();
  });

  it('넷째 줄에 자리가 있으면 그대로, 없으면 더 보기 자리만큼 자른다', () => {
    const head = [line('가 '), line('나 '), line('다 ')];
    expect(clampLines([...head, line('라마 ', 40), line('바')], 75)).toBe('가 나 다 라마');
    expect(clampLines([...head, line('0123456789', 200), line('바')], 100)).toBe('가 나 다 01234');
  });
});

describe('tightenClamp', () => {
  const lines = (...texts: string[]) => texts.map((text) => ({ text }));

  it('줄인 글이 네 줄에 들어가면 그대로 둔다', () => {
    expect(tightenClamp('가나다', lines('가', '나', '다', '… 더 보기'))).toBeNull();
    expect(tightenClamp('', lines('…', ' 더', ' 보', '기', ' '))).toBeNull();
  });

  it('다섯째 줄로 넘친 글자만큼, 적어도 한 글자는 더 줄인다', () => {
    expect(tightenClamp('가나다 라마바', lines('가', '나', '다 ', '라마바… 더 ', '보기'))).toBe(
      '가나다 라',
    );
    expect(tightenClamp('가나다', lines('가', '나', '다', '…', ' '))).toBe('가나');
    expect(tightenClamp('가🙂', lines('가', '🙂', '…', '더', '보'))).toBe('가');
  });
});

describe('추천 카드 넘기기', () => {
  it('추천이 아닌 곳을 보고 돌아오면 넘겨 둔 카드를 다시 고른다', () => {
    expect(carouselMove(-1, 3, true)).toEqual({ index: 3, scroll: true, reselect: true });
    // 넘긴 적이 없으면 답을 처음 받은 모습 그대로 둔다.
    expect(carouselMove(-1, 0, true).reselect).toBe(false);
    expect(carouselMove(2, 3, true)).toEqual({ index: 2, scroll: true, reselect: false });
  });

  it('보이는 동안에는 고른 카드가 가운데와 다를 때만 옮긴다', () => {
    expect(carouselMove(2, 0, false)).toEqual({ index: 2, scroll: true, reselect: false });
    expect(carouselMove(2, 2, false).scroll).toBe(false);
    expect(carouselMove(-1, 2, false)).toEqual({ index: 2, scroll: false, reselect: false });
  });

  it('첫 카드는 왼쪽, 나머지는 가운데에 멈춘다', () => {
    expect(carouselOffsets(3, 284, 49)).toEqual([0, 235, 519]);
    expect(carouselOffsets(2, 284, 400)).toEqual([0, 0]);
  });

  it('멈춘 자리에서 가장 가까운 카드를 고른다', () => {
    const offsets = [0, 235, 519];
    expect(nearestIndex(offsets, -20)).toBe(0);
    expect(nearestIndex(offsets, 230)).toBe(1);
    expect(nearestIndex(offsets, 600)).toBe(2);
    expect(nearestIndex([], 0)).toBe(-1);
  });
});
