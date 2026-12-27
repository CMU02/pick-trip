import { withEulReul, withRo } from '../../utils/josa';
import { tripSpanLabel } from '../../utils/mapHome';

// 대화 탭의 판단만 모았다. 컴포넌트는 이 결과를 그리기만 한다.

// 연 대화가 아직 지금 대화일 때만 보여 준다. 다른 곳에서 새 대화가 시작되면 저절로 목록으로 돌아온다.
export const isViewingTalk = (
  viewing: number | null,
  chat: { epoch: number; messages: readonly unknown[] },
): boolean => viewing === chat.epoch && chat.messages.length > 0;

// 뒤로 가기가 할 일. null이면 화면이 가로채지 않는다.
export function talkBackStep({
  viewing,
  editing,
}: {
  viewing: boolean;
  editing: boolean;
}): 'showList' | 'endEditing' | null {
  if (viewing) return 'showList';
  return editing ? 'endEditing' : null;
}

export interface TalkHeadActions {
  edit: boolean;
  startNew: boolean;
  removeAll: boolean;
}

// 목록 머리의 버튼. 보여 줄 대화가 없으면 모두 감춘다. 답을 기다리는 동안에는 지울 수 없다.
export function talkHeadActions({
  hasTalks,
  waiting,
  editing,
}: {
  hasTalks: boolean;
  waiting: boolean;
  editing: boolean;
}): TalkHeadActions {
  const nowEditing = editing && !waiting;
  return {
    edit: hasTalks && !waiting && !nowEditing,
    startNew: hasTalks && !nowEditing,
    removeAll: hasTalks && nowEditing,
  };
}

export const removeAllMessage = (count: number, withCurrent: boolean): string =>
  `${withCurrent ? '지금 대화까지' : '대화'} ${count}개를 지워요. 되돌릴 수 없어요. 바구니와 저장한 일정은 그대로예요.`;

export interface OtherRegionNotice {
  before: string;
  strong: string;
  after: string;
}

// 다른 지역을 이야기한 대화를 열었을 때의 안내. strong만 굵게 쓴다.
export function otherRegionNotice(
  talkRegion: string,
  trip: { regionName: string; nights: number | null },
): OtherRegionNotice {
  const span = trip.nights === null ? '여행' : tripSpanLabel(trip.nights);
  const strong = `지금 준비 중인 ${trip.regionName} ${span}`;
  return {
    before: `${withEulReul(talkRegion)} 이야기한 대화예요. 이어서 물으면 `,
    strong,
    after: `${withRo(strong).slice(strong.length)} 답해요.`,
  };
}

const UNDO_MS = 5000;
const UNDO_MS_SPOKEN = 10000;

// 화면 읽기로는 안내를 듣고 버튼까지 옮겨 가는 데 시간이 더 걸린다.
export const undoVisibleMs = (screenReader: boolean) => (screenReader ? UNDO_MS_SPOKEN : UNDO_MS);
