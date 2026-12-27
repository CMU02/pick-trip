import type { DamiChatMessage } from '../../hooks/useDamiChat';

// 담이의 답을 위에서부터 차례로 나타나게 할 때의 순서·지연과, 이미 본 말을 다시 움직이지 않게 하는 판단만 모았다.

export const ENTRANCE_MS = 260;
export const ENTRANCE_STEP_MS = 90;
export const ENTRANCE_SHIFT = 8;
// 가장 늦게 시작하는 요소도 이 안에 시작해, 답 하나가 0.9초 안에 다 나온다.
export const ENTRANCE_MAX_WAIT_MS = 630;
// iOS는 투명도가 0.01보다 낮은 뷰의 누름을 버린다. 차례를 기다리는 동안에도 눌리게 그 위에서 시작한다.
export const ENTRANCE_MIN_OPACITY = 0.02;

// 한 장씩 나타나는 장소 카드 수. 나머지는 마지막 차례에 함께 나타난다.
const STAGGERED_CARDS = 4;

// 앞에서 잡아 둔 차례(cursor)에 이어 언제 시작할지. 늦게 도착한 변경 카드처럼 차례가 이미 지났으면 바로 시작한다.
// withNext면 차례를 쓰지 않아 바로 다음 요소와 함께 시작한다.
export function nextEntrance(
  cursor: number,
  now: number,
  withNext = false,
): { delay: number; cursor: number } {
  const delay = Math.min(Math.max(cursor - now, 0), ENTRANCE_MAX_WAIT_MS);
  return { delay, cursor: withNext ? cursor : now + delay + ENTRANCE_STEP_MS };
}

export const cardWithNext = (index: number, count: number) =>
  index >= STAGGERED_CARDS - 1 && index < count - 1;

export type MessageToken = object | string;

// '찾는 중' 줄. 대화의 말은 아니지만 같은 방식으로 한 번만 나타난다.
export const TYPING_TOKEN = 'typing';

// 다시 그려도 같은 말인지 알아보는 값. 말풍선에는 id가 없고, 담이 답은 변경 카드가 붙거나 얼릴 때
// 메시지 객체가 바뀌어 그 안의 reply로 본다. 모자란 것을 묻는 말은 상태가 바뀔 때마다 새로 만들어진다.
export function messageToken(message: DamiChatMessage, index: number): MessageToken {
  if (message.role === 'dami') return message.reply;
  if (message.role === 'dami-local' && message.mood === 'thinking') {
    return `${index}:${message.text}`;
  }
  return message;
}

// 지도·전체 대화·대시보드 중 어디서든 한 번 그린 말. 다른 화면을 열었을 때 다시 움직이지 않게 함께 쓴다.
const drawn = new WeakSet<object>();

const isDrawn = (token: MessageToken) => typeof token === 'string' || drawn.has(token);

// 저장했다 다시 연 말은 새 객체라 처음 보는 말로 보인다. 지난 대화가 한꺼번에 움직이지 않게 이미 본 것으로 적는다.
export function markDrawn(messages: DamiChatMessage[]) {
  for (const token of messages.map((message, index) => messageToken(message, index))) {
    if (typeof token !== 'string') drawn.add(token);
  }
}

export type EntranceStage = ReturnType<typeof createEntranceStage>;

// 화면 하나의 등장 기록. typing은 화면이 열릴 때 이미 답을 기다리고 있었는지다.
export function createEntranceStage(messages: DamiChatMessage[], typing: boolean) {
  const tokens = messages.map((message, index) => messageToken(message, index));
  // 이 화면이 열리기 전에 본 말. 첫 질문은 화면이 열리면서 함께 오므로 '이미 있던 말'만으로 가리지 않는다.
  const old = new Set(tokens.filter(isDrawn));
  const lastToken = tokens.at(-1);
  if (typing && lastToken !== undefined && isDrawn(lastToken)) old.add(TYPING_TOKEN);
  const played = new Map<MessageToken, Set<string>>();
  let cursor = 0;
  // '찾는 중' 줄이 사라지면 그 자리에 들어설 말의 순서. 기다리지 않으면 -1.
  let typingAt = -1;

  return {
    // 이 말의 이 요소가 아직 나타난 적이 없는지
    waits: (token: MessageToken, name: string) => !old.has(token) && !played.get(token)?.has(name),
    takesTypingPlace: (index: number) => typingAt >= 0 && index === typingAt,
    // 요소가 그려졌다. 조건을 고치느라 감췄다 다시 그려도 움직이지 않는다.
    markPlayed: (token: MessageToken, name: string) => {
      const names = played.get(token) ?? new Set<string>();
      played.set(token, names.add(name));
    },
    // 다음 차례를 잡고 기다릴 시간을 준다. 위에 있는 요소부터 부른다.
    schedule: (now: number, withNext: boolean) => {
      const next = nextEntrance(cursor, now, withNext);
      cursor = next.cursor;
      return next.delay;
    },
    // 화면을 그릴 때마다 요소들 뒤에 부른다.
    commit: (current: DamiChatMessage[], nextTypingAt: number) => {
      markDrawn(current);
      typingAt = nextTypingAt;
      // 다음에 기다릴 때는 새로 나타난다.
      if (typingAt < 0) {
        old.delete(TYPING_TOKEN);
        played.delete(TYPING_TOKEN);
      }
    },
  };
}
