import type { DamiChatMessage, DamiLocalMessage } from '../../hooks/useDamiChat';
import type { DamiReply } from '../../types/dami';
import {
  cardWithNext,
  createEntranceStage,
  ENTRANCE_MAX_WAIT_MS,
  ENTRANCE_MS,
  ENTRANCE_STEP_MS,
  markDrawn,
  messageToken,
  nextEntrance,
  TYPING_TOKEN,
} from './entranceRules';

const replyOf = (text: string): DamiReply => ({
  text,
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
});
const user = (text: string): DamiChatMessage => ({ role: 'user', text });
const dami = (text: string): DamiChatMessage => ({
  role: 'dami',
  reply: replyOf(text),
  change: null,
});
const local = (mood: DamiLocalMessage['mood'], text: string): DamiLocalMessage => ({
  role: 'dami-local',
  mood,
  text,
  actions: [],
});

const cards = (count: number) =>
  Array.from({ length: count }, (_, index) => cardWithNext(index, count));

// 같은 순간에 그려진 요소들이 받는 지연. 값은 요소마다의 withNext다.
const delaysOf = (elements: boolean[], now = 1000) => {
  const stage = createEntranceStage([], false);
  return elements.map((withNext) => stage.schedule(now, withNext));
};

describe('등장 순서와 지연', () => {
  it('요소를 위에서부터 한 차례씩 늦춘다', () => {
    expect(delaysOf([false, false, false])).toEqual([0, ENTRANCE_STEP_MS, ENTRANCE_STEP_MS * 2]);
  });

  it('withNext는 바로 다음 요소와 함께 시작하고 차례를 쓰지 않는다', () => {
    expect(delaysOf([true, false, false])).toEqual([0, 0, ENTRANCE_STEP_MS]);
  });

  it('카드는 앞 네 장까지만 차례로, 나머지는 네 번째와 함께 나온다', () => {
    expect(delaysOf(cards(6))).toEqual([0, 90, 180, 270, 270, 270]);
    expect(delaysOf(cards(4))).toEqual([0, 90, 180, 270]);
    expect(delaysOf(cards(1))).toEqual([0]);
  });

  it('얼굴·말풍선, 칩, 카드 일곱 장, 버튼, 변경 카드가 0.9초 안에 끝난다', () => {
    const delays = delaysOf([true, false, false, ...cards(7), false, false]);
    expect(delays).toEqual([0, 0, 90, 180, 270, 360, 450, 450, 450, 450, 540, 630]);
    expect(Math.max(...delays) + ENTRANCE_MS).toBeLessThanOrEqual(900);
  });

  it('요소가 더 많아도 가장 늦은 시작을 넘기지 않는다', () => {
    expect(Math.max(...delaysOf(Array(15).fill(false)))).toBe(ENTRANCE_MAX_WAIT_MS);
  });

  it('차례가 지난 뒤에 온 요소는 바로 시작하고, 아직이면 이어서 시작한다', () => {
    expect(nextEntrance(1090, 5000).delay).toBe(0);
    expect(nextEntrance(1090, 1040)).toEqual({ delay: 50, cursor: 1090 + ENTRANCE_STEP_MS });
  });
});

describe('한 번만 나타나기', () => {
  const plays = (
    stage: ReturnType<typeof createEntranceStage>,
    message: DamiChatMessage,
    index: number,
  ) => stage.waits(messageToken(message, index), 'bubble');

  it('화면이 열리면서 함께 온 첫 질문은 나타난다', () => {
    const question = user('안녕');
    expect(plays(createEntranceStage([question], true), question, 0)).toBe(true);
  });

  it('한 번 그린 요소는 감췄다 다시 그려도 나타나지 않는다', () => {
    const reply = dami('답');
    const stage = createEntranceStage([], false);
    stage.markPlayed(messageToken(reply, 1), 'bubble');
    expect(plays(stage, reply, 1)).toBe(false);
    expect(stage.waits(messageToken(reply, 1), 'chips')).toBe(true);
  });

  it('변경 카드가 붙어 메시지 객체가 바뀌어도 같은 말로 본다', () => {
    const reply = dami('답');
    const stage = createEntranceStage([], false);
    stage.markPlayed(messageToken(reply, 1), 'bubble');
    expect(plays(stage, { ...reply }, 1)).toBe(false);
  });

  it('다른 화면에서 본 말은 나중에 연 화면에서 나타나지 않고, 새로 온 답은 나타난다', () => {
    const messages = [user('질문'), dami('답')];
    createEntranceStage([], false).commit(messages, -1);
    const opened = createEntranceStage(messages, false);
    expect(messages.map((message, index) => plays(opened, message, index))).toEqual([false, false]);
    expect(plays(opened, dami('새 답'), 3)).toBe(true);
  });

  it('저장했다 다시 연 대화는 나타나지 않고, 이어서 온 답은 나타난다', () => {
    const messages = [user('질문'), dami('답'), local('sad', '실패')];
    markDrawn(messages);
    const opened = createEntranceStage(messages, false);
    expect(messages.some((message, index) => plays(opened, message, index))).toBe(false);
    expect(plays(opened, dami('새 답'), 3)).toBe(true);
  });

  it('모자란 것을 묻는 말은 새 객체로 다시 만들어져도 같은 말로 본다', () => {
    const stage = createEntranceStage([], false);
    stage.markPlayed(messageToken(local('thinking', '언제 떠나세요?'), 2), 'bubble');
    expect(plays(stage, local('thinking', '언제 떠나세요?'), 2)).toBe(false);
    expect(plays(stage, local('thinking', '두 곳 이상 담아 주세요'), 2)).toBe(true);
    const asked = local('thinking', '언제 떠나세요?');
    expect(plays(createEntranceStage([asked], false), asked, 0)).toBe(false);
  });
});

describe("'찾는 중' 줄", () => {
  it('기다릴 때마다 한 번씩 나타난다', () => {
    const messages = [user('질문')];
    const stage = createEntranceStage(messages, true);
    expect(stage.waits(TYPING_TOKEN, 'bubble')).toBe(true);
    stage.markPlayed(TYPING_TOKEN, 'bubble');
    stage.commit(messages, 1);
    expect(stage.waits(TYPING_TOKEN, 'bubble')).toBe(false);
    stage.commit([...messages, local('sad', '실패')], -1);
    expect(stage.waits(TYPING_TOKEN, 'bubble')).toBe(true);
  });

  it('기다리는 중에 다른 화면을 열면 나타나지 않고, 그 화면에서 다시 물으면 나타난다', () => {
    const messages = [user('질문')];
    createEntranceStage(messages, true).commit(messages, 1);
    const opened = createEntranceStage(messages, true);
    expect(opened.waits(TYPING_TOKEN, 'bubble')).toBe(false);
    opened.commit([...messages, dami('답')], -1);
    expect(opened.waits(TYPING_TOKEN, 'bubble')).toBe(true);
  });

  it('줄이 있던 자리에 들어서는 말만 가려낸다', () => {
    const messages = [user('질문')];
    const stage = createEntranceStage(messages, true);
    expect(stage.takesTypingPlace(1)).toBe(false);
    stage.commit(messages, 1);
    expect([1, 2, -1].map(stage.takesTypingPlace)).toEqual([true, false, false]);
    stage.commit([...messages, dami('답')], -1);
    expect(stage.takesTypingPlace(1)).toBe(false);
  });
});
