import type { DamiChatMessage } from '../hooks/useDamiChat';
import type { DamiCondition } from '../types/dami';
import type { MapAnswer } from './mapAnswer';
import type { PeekReturnTo } from './placePeek';

// 지도 홈에서 무엇이 펼쳐져 있는지. 화면은 누른 것을 이 이벤트로 알리고 결과를 그리기만 한다.

export interface MapPeek {
  contentId: string;
  // 닫으면 돌아갈 곳. 보는 동안 다른 핀으로 옮겨도 처음 것을 지킨다.
  returnTo: PeekReturnTo;
  // 지금 답이 추천한 곳으로 열었는지. 번호와 추천한 이유를 함께 보여 준다.
  fromAnswer: boolean;
  // 대화에 짝이 되는 추천 카드가 떠 있는지. 지난 질문의 핀이나 기다리는 동안 누른 핀에는 없다.
  hasCard: boolean;
}

export interface MapHomeState {
  view: 'summary' | 'chat';
  summaryOpen: boolean;
  chatSize: 'folded' | 'half' | 'full';
  // 간단 정보는 대화 위에 잠깐 겹친다. chatSize는 그대로 두어 닫으면 보던 크기로 돌아간다.
  peek: MapPeek | null;
  editing: DamiCondition | null;
  selectedAnswerId: string | null;
  replyArrivedWhilePeek: boolean;
  searchOpen: boolean;
}

// 대화를 절반 크기로 보는 중에 장소를 눌렀을 때, 그 자리에서 무엇을 하고 있었는지.
export type PeekOrigin = Extract<PeekReturnTo, 'answer' | 'compare' | 'date'>;

export type MapHomeEvent =
  // 핀, 추천 카드, 비교 부품, 지난 대화의 장소를 눌렀을 때
  | {
      type: 'pressPlace';
      id: string;
      fromAnswer: boolean;
      hasCard: boolean;
      origin: PeekOrigin;
    }
  // 간단 정보의 화살표로 추천한 곳을 넘길 때
  | { type: 'stepPlace'; id: string }
  | { type: 'selectCard'; id: string }
  | { type: 'closePeek' }
  | { type: 'tapMap' }
  | { type: 'search'; open: boolean }
  | { type: 'send' }
  // 기다리던 답이나 실패가 왔을 때
  | { type: 'replied' }
  // 지도에 띄운 추천이 바뀌었을 때
  | { type: 'answerChanged' }
  | { type: 'openChat' }
  | { type: 'fold' }
  | { type: 'expand' }
  | { type: 'shrink' }
  | { type: 'showSummary' }
  | { type: 'toggleSummary' }
  | { type: 'edit'; condition: DamiCondition }
  | { type: 'closeEdit' }
  | { type: 'back' }
  | { type: 'reset' };

export const INITIAL_MAP_HOME: MapHomeState = {
  view: 'summary',
  summaryOpen: true,
  chatSize: 'half',
  peek: null,
  editing: null,
  selectedAnswerId: null,
  replyArrivedWhilePeek: false,
  searchOpen: false,
};

function closePeek(state: MapHomeState): MapHomeState {
  if (!state.peek) return state;
  const { returnTo, hasCard } = state.peek;
  return {
    ...state,
    peek: null,
    replyArrivedWhilePeek: false,
    // 추천 카드로 돌아가면 보던 카드와 핀을 그대로 가리킨다. 전체 대화를 줄여도 그 카드가 나온다.
    selectedAnswerId:
      (returnTo === 'answer' || returnTo === 'full') && hasCard ? state.selectedAnswerId : null,
  };
}

function returnToOf(state: MapHomeState, origin: PeekOrigin): PeekReturnTo {
  if (state.peek) return state.peek.returnTo;
  if (state.view === 'summary') return 'summary';
  if (state.chatSize === 'folded') return 'folded';
  if (state.chatSize === 'full') return 'full';
  // 고치던 조건은 닫히므로 답으로 돌아간다.
  return state.editing ? 'answer' : origin;
}

export function mapHomeReducer(state: MapHomeState, event: MapHomeEvent): MapHomeState {
  switch (event.type) {
    case 'pressPlace': {
      const { id: contentId, fromAnswer, hasCard, origin } = event;
      return {
        ...state,
        peek: { contentId, fromAnswer, hasCard, returnTo: returnToOf(state, origin) },
        selectedAnswerId: fromAnswer ? contentId : null,
        editing: null,
        searchOpen: false,
      };
    }
    case 'stepPlace':
      return state.peek
        ? {
            ...state,
            peek: { ...state.peek, contentId: event.id },
            selectedAnswerId: event.id,
          }
        : state;
    case 'selectCard':
      return { ...state, selectedAnswerId: event.id };
    case 'closePeek':
      return closePeek(state);
    case 'tapMap':
      // 대화 중에 빈 곳을 눌러도 대화는 그대로다. 지도를 옮기려고 누른 것일 수 있다.
      return state.searchOpen ? { ...state, searchOpen: false } : closePeek(state);
    case 'search':
      return { ...state, searchOpen: event.open };
    case 'send':
      return {
        ...state,
        view: 'chat',
        // 대화를 크게 읽던 중이면 그대로 둔다.
        chatSize:
          state.view === 'chat' && state.chatSize === 'full' && !state.peek ? 'full' : 'half',
        peek: null,
        editing: null,
        selectedAnswerId: null,
        replyArrivedWhilePeek: false,
      };
    case 'replied':
      return state.peek && state.view === 'chat'
        ? { ...state, replyArrivedWhilePeek: true }
        : state;
    case 'answerChanged':
      return {
        ...state,
        selectedAnswerId: null,
        // 보던 번호는 지난 답의 것이다. 보던 장소는 그대로 두고 번호만 뗀다.
        peek: state.peek && { ...state.peek, fromAnswer: false },
      };
    case 'openChat':
      return {
        ...state,
        view: 'chat',
        chatSize: 'half',
        peek: null,
        replyArrivedWhilePeek: false,
      };
    case 'fold':
      return { ...state, chatSize: 'folded', editing: null };
    case 'expand':
      return { ...state, chatSize: 'full', editing: null };
    case 'shrink':
      return state.chatSize === 'full' ? { ...state, chatSize: 'half' } : state;
    case 'showSummary':
      return { ...INITIAL_MAP_HOME, searchOpen: state.searchOpen };
    case 'toggleSummary':
      return { ...state, summaryOpen: !state.summaryOpen };
    case 'edit':
      return {
        ...state,
        view: 'chat',
        chatSize: 'half',
        peek: null,
        replyArrivedWhilePeek: false,
        // 펼친 칩을 다시 누르면 닫는다.
        editing: state.editing === event.condition ? null : event.condition,
      };
    case 'closeEdit':
      return { ...state, editing: null };
    case 'back':
      if (state.searchOpen) return { ...state, searchOpen: false };
      if (state.editing) return { ...state, editing: null };
      if (state.peek) return closePeek(state);
      return state.view === 'chat' && state.chatSize === 'full'
        ? { ...state, chatSize: 'half' }
        : state;
    case 'reset':
      return INITIAL_MAP_HOME;
  }
}

// 뒤로 가기로 더 닫을 것이 없으면 지도를 닫는다.
export const nothingToClose = (state: MapHomeState) =>
  mapHomeReducer(state, { type: 'back' }) === state;

const RECOVERY_INTERVAL_MS = 60 * 1000;

// 지도의 웹 프로세스가 사라졌을 때(주로 백그라운드에서 시스템이 거둔다) 묻지 않고 다시 불러와도 되는지.
// 곧바로 또 사라지면 되풀이하지 않고 오류 카드를 보여 준다.
export const recoversAlone = (lastRecoveredAt: number | null, now: number) =>
  lastRecoveredAt === null || now - lastRecoveredAt >= RECOVERY_INTERVAL_MS;

// 장소를 누른 순간 마지막 말풍선이 무엇을 묻고 있었는지.
export function peekOrigin(
  contentId: string,
  // 최근 질문의 답이 추천한 곳
  answer: MapAnswer | null,
  last: DamiChatMessage | undefined,
): PeekOrigin {
  const parts = last?.role === 'dami' ? (last.reply.surface?.parts ?? []) : [];
  if (parts.some((part) => part.kind === 'DatePicker')) return 'date';
  if (!answer?.compared.length) return 'answer';
  return answer.cards.some((card) => card.content.id === contentId) ? 'answer' : 'compare';
}
