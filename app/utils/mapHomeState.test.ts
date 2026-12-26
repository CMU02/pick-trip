import { describe, expect, it, vi } from 'vitest';
import type { DamiChatMessage } from '../hooks/useDamiChat';
import type { MapAnswer } from './mapAnswer';
import {
  INITIAL_MAP_HOME,
  type MapHomeEvent,
  type MapHomeState,
  mapHomeReducer,
  nothingToClose,
  peekOrigin,
  recoversAlone,
} from './mapHomeState';

vi.mock('../services/apiClient', () => ({ apiClient: {} }));

const run = (events: MapHomeEvent[], from: Partial<MapHomeState> = {}) =>
  events.reduce(mapHomeReducer, { ...INITIAL_MAP_HOME, ...from });

const press = (
  id: string,
  over: Partial<Extract<MapHomeEvent, { type: 'pressPlace' }>> = {},
): MapHomeEvent => ({
  type: 'pressPlace',
  id,
  fromAnswer: false,
  hasCard: over.fromAnswer ?? false,
  origin: 'answer',
  ...over,
});

const CHAT = { view: 'chat' } as const;

describe('지도에서 누르기', () => {
  it('대화 전에 핀을 누르면 간단 정보가 나오고, 빈 곳을 누르면 요약으로 돌아간다', () => {
    const open = run([press('a')]);
    expect(open.peek).toEqual({
      contentId: 'a',
      returnTo: 'summary',
      fromAnswer: false,
      hasCard: false,
    });
    expect(mapHomeReducer(open, { type: 'tapMap' })).toEqual(INITIAL_MAP_HOME);
  });

  it('번호 핀은 추천에서 연 것으로 두고 핀도 함께 고른다', () => {
    const state = run([press('b', { fromAnswer: true })], CHAT);
    expect(state.peek).toEqual({
      contentId: 'b',
      returnTo: 'answer',
      fromAnswer: true,
      hasCard: true,
    });
    expect(state.selectedAnswerId).toBe('b');
    expect(run([{ type: 'stepPlace', id: 'c' }], state)).toMatchObject({
      peek: { contentId: 'c', returnTo: 'answer', fromAnswer: true },
      selectedAnswerId: 'c',
    });
  });

  it('작은 점을 누르면 번호 핀 선택은 풀린다', () => {
    const state = run([{ type: 'selectCard', id: 'b' }, press('x')], CHAT);
    expect(state.selectedAnswerId).toBeNull();
    expect(state.peek).toMatchObject({ contentId: 'x', fromAnswer: false });
  });

  it('보는 중에 다른 핀을 누르면 장소만 바뀌고 돌아갈 곳은 처음 것이다', () => {
    const state = run(
      [press('b', { fromAnswer: true, origin: 'compare' }), press('x', { origin: 'answer' })],
      CHAT,
    );
    expect(state.peek).toEqual({
      contentId: 'x',
      returnTo: 'compare',
      fromAnswer: false,
      hasCard: false,
    });
  });

  it('날짜를 고르다 누르면 날짜 고르기로, 접어 둔 때 누르면 접힌 대화로 돌아간다', () => {
    expect(run([press('x', { origin: 'date' })], CHAT).peek?.returnTo).toBe('date');
    const folded = run([{ type: 'fold' }, press('x')], CHAT);
    expect(folded.peek?.returnTo).toBe('folded');
    expect(run([{ type: 'closePeek' }], folded)).toMatchObject({ chatSize: 'folded', peek: null });
  });

  it('추천 카드로 돌아갈 때만 고른 카드를 남긴다', () => {
    const answer = [press('b', { fromAnswer: true }), { type: 'closePeek' } as const];
    expect(run(answer, CHAT).selectedAnswerId).toBe('b');
    expect(run(answer, { ...CHAT, chatSize: 'full' }).selectedAnswerId).toBe('b');
    expect(run(answer).selectedAnswerId).toBeNull();
    expect(run(answer, { ...CHAT, chatSize: 'folded' }).selectedAnswerId).toBeNull();
  });

  it('돌아갈 카드가 없는 지난 답의 핀은 닫으면 선택이 풀린다', () => {
    const state = run(
      [press('b', { fromAnswer: true, hasCard: false }), { type: 'closePeek' }],
      CHAT,
    );
    expect(state.selectedAnswerId).toBeNull();
  });

  it('대화 중에 빈 곳을 누르면 아무것도 바뀌지 않는다', () => {
    const chat = run([{ type: 'edit', condition: 'COMPANION' }], CHAT);
    expect(mapHomeReducer(chat, { type: 'tapMap' })).toBe(chat);
  });

  it('조건을 고치는 중에 핀을 누르면 고치기를 닫고, 돌아가면 답이다', () => {
    const state = run(
      [{ type: 'edit', condition: 'TRIP_DATE' }, press('x', { origin: 'date' })],
      CHAT,
    );
    expect(state).toMatchObject({ editing: null, peek: { returnTo: 'answer' } });
  });
});

describe('검색을 펼친 뒤', () => {
  it('지도를 누르면 접기만 하고, 핀을 누르면 간단 정보도 연다', () => {
    const open = run([press('a'), { type: 'search', open: true }]);
    expect(run([{ type: 'tapMap' }], open)).toMatchObject({
      searchOpen: false,
      peek: { contentId: 'a' },
    });
    expect(run([press('b')], open)).toMatchObject({
      searchOpen: false,
      peek: { contentId: 'b' },
    });
  });

  it('대화 중에 펼쳤다 접으면 펼치기 전 그대로다', () => {
    const chat = run([{ type: 'selectCard', id: 'b' }], CHAT);
    expect(
      run(
        [
          { type: 'search', open: true },
          { type: 'search', open: false },
        ],
        chat,
      ),
    ).toEqual(chat);
  });
});

describe('대화', () => {
  it('질문을 보내면 간단 정보와 고치기를 닫고 대화로 간다', () => {
    expect(run([press('a'), { type: 'send' }])).toMatchObject({ view: 'chat', peek: null });
    expect(run([{ type: 'edit', condition: 'REGION' }, { type: 'send' }]).editing).toBeNull();
    expect(run([{ type: 'fold' }, { type: 'send' }], CHAT).chatSize).toBe('half');
  });

  it('크게 읽던 중에 보내면 크기를 지키고, 거기서 연 간단 정보에서 보내면 지도를 보여 준다', () => {
    expect(run([{ type: 'expand' }, { type: 'send' }], CHAT).chatSize).toBe('full');
    expect(run([{ type: 'expand' }, press('a'), { type: 'send' }], CHAT).chatSize).toBe('half');
  });

  it('간단 정보를 보는 동안 답이 오면 그대로 두고 표시만 하며, 위 줄을 누르면 답을 연다', () => {
    const arrived = run([{ type: 'send' }, press('x'), { type: 'replied' }]);
    expect(arrived).toMatchObject({ peek: { contentId: 'x' }, replyArrivedWhilePeek: true });
    expect(run([{ type: 'openChat' }], arrived)).toMatchObject({
      peek: null,
      replyArrivedWhilePeek: false,
      chatSize: 'half',
    });
    expect(run([{ type: 'closePeek' }], arrived).replyArrivedWhilePeek).toBe(false);
    expect(run([{ type: 'send' }, { type: 'replied' }]).replyArrivedWhilePeek).toBe(false);
  });

  it('답이 바뀌면 선택을 풀고, 보던 장소는 번호 없이 남긴다', () => {
    const state = run([press('b', { fromAnswer: true }), { type: 'answerChanged' }], CHAT);
    expect(state).toMatchObject({
      selectedAnswerId: null,
      peek: { contentId: 'b', fromAnswer: false },
    });
  });

  it('전체 대화에서 장소를 봤다 닫으면 전체 대화로 돌아간다', () => {
    const state = run([{ type: 'expand' }, press('a', { origin: 'compare' })], CHAT);
    expect(state.peek?.returnTo).toBe('full');
    expect(run([{ type: 'closePeek' }], state)).toMatchObject({ peek: null, chatSize: 'full' });
  });

  it('요약으로 갔다가 이어 보면 절반 크기 대화다', () => {
    const summary = run([{ type: 'toggleSummary' }, { type: 'fold' }, { type: 'showSummary' }], {
      ...CHAT,
      selectedAnswerId: 'b',
    });
    expect(summary).toEqual(INITIAL_MAP_HOME);
    expect(run([{ type: 'openChat' }], summary)).toMatchObject({ view: 'chat', chatSize: 'half' });
  });

  it('조건 칩을 다시 누르면 닫고, 접거나 펼치면 고치기도 닫는다', () => {
    const edit = { type: 'edit', condition: 'COMPANION' } as const;
    expect(run([edit], CHAT).editing).toBe('COMPANION');
    expect(run([edit, edit], CHAT).editing).toBeNull();
    expect(run([edit, { type: 'fold' }], CHAT).editing).toBeNull();
    // 전체 대화의 '날짜 정하기'는 지도 위 달력을 연다.
    expect(run([edit], { ...CHAT, chatSize: 'full' }).chatSize).toBe('half');
  });

  it('새 일정·로그아웃이면 처음으로 돌아간다', () => {
    expect(run([{ type: 'expand' }, press('a'), { type: 'reset' }], CHAT)).toEqual(
      INITIAL_MAP_HOME,
    );
  });
});

describe('뒤로 가기', () => {
  it('검색, 고치기, 간단 정보, 전체 대화 순으로 하나씩 닫고 마지막에 지도를 닫는다', () => {
    let state: MapHomeState = {
      ...INITIAL_MAP_HOME,
      ...CHAT,
      chatSize: 'full',
      searchOpen: true,
      editing: 'REGION',
      peek: { contentId: 'a', returnTo: 'answer', fromAnswer: false, hasCard: false },
    };
    const left = () => [
      state.searchOpen && '검색',
      state.editing && '고치기',
      state.peek && '간단 정보',
      state.chatSize === 'full' && '전체 대화',
    ];
    for (const closed of ['검색', '고치기', '간단 정보', '전체 대화']) {
      expect(left()).toContain(closed);
      expect(nothingToClose(state)).toBe(false);
      state = mapHomeReducer(state, { type: 'back' });
      expect(left()).not.toContain(closed);
    }
    expect(nothingToClose(state)).toBe(true);
  });
});

it('지도 프로세스가 사라지면 한 번은 스스로 다시 불러오고, 곧바로 또 사라지면 멈춘다', () => {
  expect(recoversAlone(null, 1000)).toBe(true);
  expect(recoversAlone(1000, 31_000)).toBe(false);
  expect(recoversAlone(1000, 61_000)).toBe(true);
});

describe('peekOrigin', () => {
  const place = (id: string) => ({ content: { id }, reason: '', number: 1 });
  const answer = (cards: string[], compared: string[]) =>
    ({ cards: cards.map(place), compared: compared.map(place) }) as unknown as MapAnswer;
  const asking = (kind: string) =>
    ({ role: 'dami', reply: { surface: { parts: [{ kind }] } } }) as unknown as DamiChatMessage;

  it('비교하는 중이면 비교로, 카드로 추천한 곳이면 답으로 돌아간다', () => {
    expect(peekOrigin('a', answer([], ['a', 'b']), undefined)).toBe('compare');
    expect(peekOrigin('x', answer([], ['a', 'b']), undefined)).toBe('compare');
    expect(peekOrigin('c', answer(['c'], ['a', 'b']), undefined)).toBe('answer');
    expect(peekOrigin('c', answer(['c'], []), undefined)).toBe('answer');
  });

  it('마지막 말이 날짜를 묻고 있으면 날짜로 돌아간다', () => {
    expect(peekOrigin('c', answer(['c'], []), asking('DatePicker'))).toBe('date');
    expect(peekOrigin('c', null, asking('CompanionPicker'))).toBe('answer');
  });
});
