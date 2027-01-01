import { useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { isMixedRegionGroup } from '../components/dami/damiCardRules';
import { REGIONS } from '../constants/regions';
import { useAppState } from '../contexts/AppStateContext';
import { aiConsent } from '../services/aiConsent';
import { toErrorMessage } from '../services/apiError';
import { fetchContentSummaries } from '../services/contentService';
import { planDamiActions } from '../services/damiActions';
import { buildDamiTrip, sendDamiMessage } from '../services/damiService';
import { reportSheet } from '../services/reportSheet';
import type { BasketItem } from '../types/basket';
import type { CompanionType, StylePreference } from '../types/companion';
import type { Content } from '../types/content';
import type {
  DamiAction,
  DamiHistoryTurn,
  DamiMapView,
  DamiMissing,
  DamiMood,
  DamiReply,
  DamiStep,
} from '../types/dami';
import type { DamiSurfaceValues } from '../types/damiSurface';
import type { TravelMode } from '../types/itinerary';
import type { Priority } from '../types/priority';
import type { TripDate } from '../types/trip';
import {
  createDamiChange,
  type DamiChange,
  type DamiSnapshot,
  diffSnapshots,
  mergeDamiChange,
  nextSnapshot,
  sameSnapshot,
  withoutConditions,
} from '../utils/damiChanges';
import {
  type DamiConditionState,
  latestReplyIndex,
  replyConditionChips,
  toConditionState,
} from '../utils/damiConditions';
import { withEulReul, withEunNeun, withRo } from '../utils/josa';
import { mentionedPlaces } from '../utils/mapAnswer';
import { PLAN_PREVIEW_PREFIX, questionBefore, replyAiText } from '../utils/reportContent';
import type { RestoredTalk } from '../utils/talks';
import { toDateString, toDurationType } from '../utils/tripDate';
import { type Decided, type DecidedKey, decidedAfter, visibleTrip } from '../utils/tripDecided';

const MAX_TURNS = 20;
// 서버에 보낼 때 턴마다 장소를 12개까지만 싣는다(damiService의 MAX_HISTORY_PLACES와 같은 값).
// 비교한 두 곳을 앞에 두려면 자르기 전에 순서를 정해야 해서 여기서도 같은 상한을 쓴다.
const MAX_TURN_PLACES = 12;
// 부품 조작 뒤 다음 렌더 커밋을 기다리는 최대 시간. 같은 값으로 setState해 렌더가 없으면 이만큼 뒤에 푼다.
const COMMIT_WAIT_MS = 300;
const ALREADY_REPORTED = '이미 신고한 답이에요.';
const LOGIN_HINT = '로그인하면 더 대화할 수 있어요.';
const APPLY_FAILED = '바꾸는 중에 문제가 생겼어요. 바구니에서 확인해 주세요.';
const UNKNOWN_ERROR = '잠시 후 다시 보내 주세요.';

export type { DamiChange } from '../utils/damiChanges';

// 로컬 말풍선에 붙는 버튼. retry는 처음 보낼 때의 지도 범위까지 같은 말을 다시 보내고,
// say는 text를 그대로 담이에게 보낸다. addPlaces는 담이가 추천한 곳을 담는다.
export type DamiLocalAction =
  | { kind: 'explore' }
  | { kind: 'retry'; text: string; mapView?: DamiMapView }
  | { kind: 'login' }
  | { kind: 'basket' }
  | { kind: 'say'; label: string; text: string }
  | { kind: 'pickDate' }
  | { kind: 'addPlaces'; contents: Content[] };

export interface DamiLocalMessage {
  role: 'dami-local';
  text: string;
  mood: DamiMood;
  actions: DamiLocalAction[];
}

// change: 그 답의 변경 카드. 같은 답에서 부품을 다시 조작하면 쌓지 않고 이 한 장이 바뀐다.
// regionId: 답이 온 순간의 여행 지역. 뒤에 지역이 바뀌면 이 답의 핀을 지도에서 걷는 데 쓴다.
// frozen: 그 답의 surface가 비활성이 될 때(다음 메시지를 보낼 때) 앱 상태 스냅숏. 지난 부품은 이 값으로 그린다.
// frozenConditions: 같은 때 얼린 조건. 지난 답의 조건 칩은 이 값으로 그린다.
// reported: 신고한 답. 대화와 함께 저장된다. 전에 저장한 대화에는 없다.
export type DamiChatMessage =
  | { role: 'user'; text: string }
  | {
      role: 'dami';
      reply: DamiReply;
      change: DamiChange | null;
      regionId?: string | null;
      frozen?: DamiSurfaceValues;
      frozenConditions?: DamiConditionState;
      reported?: true;
    }
  | DamiLocalMessage;

export interface DamiChatState {
  messages: DamiChatMessage[];
  // 서버에 보낼 이전 턴. 답을 받은 턴만 쌓는다 — 실패한 문장을 다시 보내도 중복되지 않는다.
  turns: DamiHistoryTurn[];
  pending: boolean;
  // 서버 답을 기다리는 중(스켈레톤 표시). pending과 달리 답이 온 뒤 action 적용·되돌리기·부품 적용 중에는 false다.
  awaitingReply: boolean;
  lastReply: DamiReply | null;
  // 고를 말에 없는 동행("친구들과"). 앱의 동행이 정해지면 비운다.
  companionNote: string | null;
  // 로그아웃·새 일정으로 대화를 비울 때마다 1씩 오른다. 그 전에 보낸 요청의 답은 버린다.
  epoch: number;
  // 다시 연 대화의 추천 가운데 지금은 없는 장소
  goneIds: string[];
}

export type DamiChatEvent =
  | {
      type: 'send';
      text: string;
      freeze?: DamiSurfaceValues;
      freezeConditions?: DamiConditionState;
    }
  | { type: 'reply'; epoch: number; text: string; reply: DamiReply; regionId?: string | null }
  | { type: 'local'; epoch: number; message: DamiLocalMessage }
  | { type: 'retry'; message: DamiLocalMessage }
  | { type: 'change'; epoch: number; reply: DamiReply; change: DamiChange }
  | { type: 'undo-state'; epoch: number; reply: DamiReply; undo: DamiChange['undo'] }
  | { type: 'reported'; epoch: number; reply: DamiReply }
  | { type: 'note'; epoch: number; note: string | null }
  | { type: 'missing-filled' }
  | { type: 'undo-start' }
  | { type: 'surface-start' }
  | { type: 'settle'; epoch: number }
  | { type: 'gone'; epoch: number; ids: string[] }
  | { type: 'reset'; epoch: number }
  // 저장해 둔 대화로 바꾼다. reset처럼 새 세대로 시작한다.
  | { type: 'open'; epoch: number; talk: RestoredTalk };

export const createDamiChatState = (): DamiChatState => ({
  messages: [],
  turns: [],
  pending: false,
  awaitingReply: false,
  lastReply: null,
  companionNote: null,
  epoch: 0,
  goneIds: [],
});

const retryOf = (message: DamiLocalMessage) => message.actions.find((a) => a.kind === 'retry');

export const retryTextOf = (message: DamiLocalMessage) => retryOf(message)?.text;

// "다시 보내기"는 가장 최근 실패 말풍선에서만, 그 뒤로 사용자가 새로 말하지 않았을 때만 누를 수 있다.
// 오래된 문장을 대화 중간에 다시 보내지 않게 한다.
export function lastRetryBubble(messages: DamiChatMessage[]): DamiLocalMessage | undefined {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.role === 'user') return undefined;
    if (m.role === 'dami-local' && retryTextOf(m) !== undefined) return m;
  }
  return undefined;
}

// 변경 카드도 "다시 보내기"처럼 마지막 답의 것만, 그 뒤로 사용자가 말하지 않았을 때만 되돌릴 수 있다.
export function latestChange(
  messages: DamiChatMessage[],
): { role: 'dami'; reply: DamiReply; change: DamiChange } | undefined {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.role === 'user') return undefined;
    if (m.role === 'dami' && m.change) {
      return { role: 'dami', reply: m.reply, change: m.change };
    }
  }
  return undefined;
}

function activeSurfaceIndex(messages: DamiChatMessage[]): number {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.role === 'user') return -1;
    if (m.role === 'dami') return m.reply.surface ? i : -1;
  }
  return -1;
}

// 부품을 누를 수 있는 답. 되돌리기와 같은 기준으로, 뒤에 사용자 말이 없는 마지막 담이 답의 surface만 활성이다.
// lastReply를 쓰지 않는 것은 전송이 실패해도 lastReply가 직전 답을 가리키기 때문이다.
export function activeSurfaceReply(messages: DamiChatMessage[]): DamiReply | undefined {
  const m = messages[activeSurfaceIndex(messages)];
  return m?.role === 'dami' ? m.reply : undefined;
}

// 다음 턴 history에 실을 장소. 비교한 두 곳을 먼저 두어 "아까 왼쪽 거" 같은 말이 상한에 잘리지 않게 한다.
function historyPlaces(reply: DamiReply): DamiHistoryTurn['places'] {
  const { surface } = reply;
  const compared = surface
    ? surface.parts.flatMap((part) =>
        part.kind === 'PlaceCompare'
          ? part.placeIds.flatMap((id) => surface.places[id]?.content ?? [])
          : [],
      )
    : [];
  const unique = new Map<string, Content>();
  for (const content of [...compared, ...reply.places.map((p) => p.content)]) {
    if (!unique.has(content.id)) unique.set(content.id, content);
  }
  return [...unique.values()].slice(0, MAX_TURN_PLACES).map((content) => ({
    contentId: content.id,
    title: content.name,
    region: content.regionId.toUpperCase(),
  }));
}

// 'send'·'retry'가 상태를 바꾸지 않으면(같은 객체) 보내지 않는다. 답을 기다리는 중의 두 번째 전송을 막는다.
// 'reply'·'local'·'settle'은 보낸 때의 epoch를 싣는다. 그사이 대화가 리셋됐으면 버린다.
export function reduceDamiChat(state: DamiChatState, event: DamiChatEvent): DamiChatState {
  const startsOver = event.type === 'reset' || event.type === 'open';
  if ('epoch' in event && !startsOver && event.epoch !== state.epoch) return state;
  switch (event.type) {
    // 보내는 순간 직전 활성 surface와 조건 칩을 그때 앱 상태로 동결한다. 이미 동결된 값은 덮지 않는다.
    case 'send': {
      if (state.pending || !event.text.trim()) return state;
      const { freeze, freezeConditions } = event;
      const active = freeze ? activeSurfaceIndex(state.messages) : -1;
      const latest = freezeConditions ? latestReplyIndex(state.messages) : -1;
      const messages = state.messages.map((m, i) => {
        if (m.role !== 'dami') return m;
        const values = i === active && !m.frozen;
        const conditions = i === latest && !m.frozenConditions;
        return values || conditions
          ? {
              ...m,
              ...(values ? { frozen: freeze } : null),
              ...(conditions ? { frozenConditions: freezeConditions } : null),
            }
          : m;
      });
      return {
        ...state,
        pending: true,
        awaitingReply: true,
        messages: [...messages, { role: 'user', text: event.text }],
      };
    }
    // 사용자 말풍선은 처음 보낼 때 이미 있다. 실패 말풍선만 지우고 같은 문장을 다시 보낸다.
    case 'retry':
      if (state.pending || !retryTextOf(event.message)) return state;
      return {
        ...state,
        pending: true,
        awaitingReply: true,
        messages: state.messages.filter((m) => m !== event.message),
      };
    case 'reply': {
      const turn: DamiHistoryTurn = {
        user: event.text,
        dami: event.reply.text,
        places: historyPlaces(event.reply),
      };
      return {
        ...state,
        awaitingReply: false,
        messages: [
          ...state.messages,
          { role: 'dami', reply: event.reply, change: null, regionId: event.regionId },
        ],
        turns: [...state.turns, turn].slice(-MAX_TURNS),
        lastReply: event.reply,
      };
    }
    case 'local': {
      // 같은 안내(예: 모자란 조건)를 연달아 누르면 말풍선을 또 붙이지 않는다.
      const last = state.messages[state.messages.length - 1];
      if (last?.role === 'dami-local' && last.text === event.message.text) return state;
      return { ...state, messages: [...state.messages, event.message] };
    }
    case 'change':
      return {
        ...state,
        messages: state.messages.map((m) =>
          m.role === 'dami' && m.reply === event.reply
            ? { ...m, change: mergeDamiChange(m.change, event.change) }
            : m,
        ),
      };
    case 'undo-state': {
      const target = state.messages.find((m) => m.role === 'dami' && m.reply === event.reply);
      const change = target?.role === 'dami' ? target.change : null;
      if (!change) return state;
      return {
        ...state,
        companionNote: event.undo === 'undone' ? change.noteBefore : state.companionNote,
        messages: state.messages.map((m) =>
          m === target ? { ...target, change: { ...change, undo: event.undo } } : m,
        ),
      };
    }
    case 'reported':
      return {
        ...state,
        messages: state.messages.map((m) =>
          m.role === 'dami' && m.reply === event.reply ? { ...m, reported: true } : m,
        ),
      };
    case 'note':
      return state.companionNote === event.note ? state : { ...state, companionNote: event.note };
    // 다 채운 물음은 대화에서도 지운다. 남겨 두면 뒤에 한 곳을 뺐을 때 묻지 않은 말풍선이 되살아난다.
    case 'missing-filled': {
      const messages = withCurrentMissing(state.messages, [], state.lastReply);
      return messages === state.messages ? state : { ...state, messages };
    }
    // 되돌리거나 부품 조작을 적용하는 동안 pending을 잡아 send·retry와 두 번째 조작을 막는다. 끝은 'settle'.
    case 'undo-start':
    case 'surface-start':
      return state.pending ? state : { ...state, pending: true };
    case 'settle':
      return { ...state, pending: false, awaitingReply: false };
    case 'gone':
      return { ...state, goneIds: event.ids };
    case 'reset':
      return { ...createDamiChatState(), epoch: event.epoch };
    case 'open':
      // 그사이 로그아웃 등으로 더 새 세대가 시작됐으면 옛 대화로 되돌아가지 않는다.
      return event.epoch < state.epoch
        ? state
        : { ...createDamiChatState(), ...event.talk, epoch: event.epoch };
  }
}

// apiClient 인터셉터가 toApiError로 code·message를 얹어 reject한다. code가 없으면 코드 버그라 문구를 감춘다.
export function damiErrorBubble(
  error: unknown,
  text: string,
  isGuest: boolean,
  mapView?: DamiMapView | null,
): DamiLocalMessage {
  const retry: DamiLocalAction = { kind: 'retry', text, ...(mapView ? { mapView } : null) };
  const explore: DamiLocalAction = { kind: 'explore' };
  const bubble = (message: string, actions: DamiLocalAction[]): DamiLocalMessage => ({
    role: 'dami-local',
    mood: 'sad',
    text: message,
    actions,
  });
  const code = (error as { code?: unknown } | null)?.code;
  if (typeof code !== 'string') return bubble(UNKNOWN_ERROR, [retry]);
  const message = toErrorMessage(error, UNKNOWN_ERROR);
  switch (code) {
    case 'DAMI_RATE_LIMITED':
      return isGuest
        ? bubble(`${message}\n${LOGIN_HINT}`, [{ kind: 'login' }, explore])
        : bubble(message, [explore]);
    case 'DAMI_TIMEOUT':
    case 'DAMI_PROVIDER_FAILED':
      return bubble(message, [retry, explore]);
    case 'NETWORK_ERROR':
    case 'TOKEN_REFRESH_FAILED':
      return bubble(message, [retry]);
    default:
      return bubble(message, []);
  }
}

// 모자란 것이 여럿이어도 처음 하나만 묻는다. 순서는 missingForPlan이 정한다.
export function missingSentence([first]: DamiMissing[]): string {
  switch (first) {
    case 'REGION':
      return '어느 지역으로 갈지 알려 주세요.';
    case 'PLACES':
      return '가 볼 곳을 두 곳 이상 담아 주세요.';
    case 'TRIP_DATE':
      return '언제 떠나는지 알려 주세요.';
  }
}

// 장소를 묻는 말풍선인지. 앞 답의 추천 카드에서 고르면 되므로 카드를 가리지 않는다.
export const asksForPlaces = (message: DamiLocalMessage) =>
  message.text === missingSentence(['PLACES']);

// 모자란 조건을 묻는 말풍선. 바로 정할 수 있는 것은 버튼으로 함께 준다.
export function missingBubble(
  missing: DamiMissing[],
  lastReply: DamiReply | null,
): DamiLocalMessage {
  const [asked] = missing;
  const actions: DamiLocalAction[] = [];
  if (asked === 'TRIP_DATE') actions.push({ kind: 'pickDate' });
  const places = lastReply?.places ?? [];
  if (asked === 'PLACES' && places.length && !isMixedRegionGroup(places)) {
    actions.push({ kind: 'addPlaces', contents: places.map((place) => place.content) });
  }
  return { role: 'dami-local', mood: 'thinking', text: missingSentence(missing), actions };
}

// 마지막 질문 뒤에 모자란 것을 물은 말풍선을 지금 상태에 맞춘다. 그사이 담거나 정했으면 남은 것만 묻고,
// 다 갖춰졌으면 뺀다. 이미 채운 것을 계속 물으면 앞 답의 카드와 버튼이 가려져 다음으로 갈 길이 없다.
export function withCurrentMissing(
  messages: DamiChatMessage[],
  missing: DamiMissing[],
  lastReply: DamiReply | null,
): DamiChatMessage[] {
  const asked = messages.findLastIndex((message) => message.role === 'user');
  const isAsking = (message: DamiChatMessage, index: number) =>
    index > asked && message.role === 'dami-local' && message.mood === 'thinking';
  if (!messages.some((message, index) => isAsking(message, index))) return messages;
  if (!missing.length) return messages.filter((message, index) => !isAsking(message, index));
  const bubble = missingBubble(missing, lastReply);
  return messages.map((message, index) => (isAsking(message, index) ? { ...bubble } : message));
}

export const PLAN_REQUEST = '이대로 일정 만들어 줘';

// 필요한 것이 다 있으면 서버에 묻지 않고 앱이 미리보기를 띄운다. 값은 모두 앱이 갖고 있어
// 담이 답을 기다리거나 하루 횟수를 쓸 까닭이 없다.
const planPreviewReply = (surfaceId: string): DamiReply => ({
  text: '준비됐어요. 이렇게 만들어 볼까요?',
  mood: 'happy',
  places: [],
  actions: [],
  suggestions: ['출발은 10시로', '한 곳 더 넣을래'],
  missing: [],
  readyToPlan: true,
  conditions: [],
  step: 'PLAN',
  companionNote: null,
  surface: {
    surfaceId,
    parts: [
      { kind: 'PlanPreview', id: 'preview' },
      { kind: 'PrimaryButton', id: 'plan' },
    ],
    places: {},
    compareFacts: {},
    trip: { startDate: null, nights: null, companion: null, travelModes: [] },
  },
});

// '이대로 일정 만들기'. 대화를 비우고 넘어가는 것은 미리보기의 '이 일정으로 만들기'가 한다.
export function showPlanPreview(
  frozen: Pick<Extract<DamiChatEvent, { type: 'send' }>, 'freeze' | 'freezeConditions'>,
  deps: Pick<DamiSurfaceDeps, 'getState' | 'dispatch'>,
): void {
  const before = deps.getState();
  if (deps.dispatch({ type: 'send', text: PLAN_REQUEST, ...frozen }) === before) return;
  const { epoch } = before;
  const reply = planPreviewReply(`${PLAN_PREVIEW_PREFIX}${epoch}-${before.messages.length}`);
  deps.dispatch({ type: 'reply', epoch, text: PLAN_REQUEST, reply });
  deps.dispatch({ type: 'settle', epoch });
}

const regionNameOf = (regionId: string | null | undefined) =>
  REGIONS.find((region) => region.id === regionId)?.name ?? null;

// 다른 지역이라 담지 않은 곳이 있을 때. 어느 지역인지와 이어서 할 수 있는 것을 알려 준다.
export function otherRegionBubble(
  dropped: Pick<Content, 'name' | 'regionId'>[],
  regionId: string | null,
): DamiLocalMessage {
  const [first] = dropped;
  const names = dropped.length > 1 ? `${first.name} 외 ${dropped.length - 1}곳` : first.name;
  const other = isMixedRegionGroup(dropped.map((content) => ({ content })))
    ? null
    : regionNameOf(first.regionId);
  const here = regionNameOf(regionId);
  const actions: DamiLocalAction[] = [];
  if (other) {
    actions.push({
      kind: 'say',
      label: `${withRo(other)} 바꾸기`,
      text: `${withRo(other)} 바꿔 줘`,
    });
  }
  if (here) {
    actions.push({
      kind: 'say',
      label: `${here}에서 비슷한 곳`,
      text: `${here}에서 비슷한 곳 추천해 줘`,
    });
  }
  return {
    role: 'dami-local',
    mood: 'sad',
    text: `${withEunNeun(names)} ${other ?? '다른 지역'}에 있어서 담지 않았어요. 바구니에는 한 지역만 담을 수 있어요.`,
    actions,
  };
}

const keptBubble = ({ from, count }: RegionChangeInfo): DamiLocalMessage => ({
  role: 'dami-local',
  mood: 'neutral',
  text: `그대로 둘게요. ${from ? `${from} ` : ''}바구니 ${count}곳도 남아 있어요.`,
  actions: [],
});

const failedBubble = (): DamiLocalMessage => ({
  role: 'dami-local',
  mood: 'sad',
  text: APPLY_FAILED,
  actions: [{ kind: 'basket' }],
});

// 이번·이전 턴 카드에 있는 장소는 다시 받지 않는다. 결과는 ids 순서를 따른다.
export async function resolveContents(
  ids: string[],
  messages: DamiChatMessage[],
): Promise<Content[]> {
  const known = mentionedPlaces(messages);
  const missing = ids.filter((id) => !known.has(id));
  if (missing.length) {
    for (const content of await fetchContentSummaries(missing)) known.set(content.id, content);
  }
  return ids.flatMap((id) => known.get(id) ?? []);
}

// 지역을 바꾸면 바구니가 비워진다는 확인에 쓰는 값. placeName이 있으면 그 장소를 담으려는 것이다.
export interface RegionChangeInfo {
  from: string | null;
  to: string;
  count: number;
  placeName?: string;
}

export interface DamiApplyDeps {
  current: { regionId: string | null; hasBasketItems: boolean; tripDate: TripDate | null };
  confirmRegionChange: (info: RegionChangeInfo) => Promise<boolean>;
  setTripRegion: (regionId: string) => Promise<void>;
  handleChangeTripDate: (value: TripDate) => void;
  setCompanion: (value: CompanionType | null) => void;
  setStylePrefs: (value: StylePreference[]) => void;
  setTravelModes: (value: TravelMode[]) => void;
  resolveContents: (ids: string[]) => Promise<Content[]>;
  addPlaces: (contents: Content[]) => Promise<void>;
  removePlaces: (contentIds: string[]) => Promise<void>;
  // 적용 도중 대화가 리셋되면(로그아웃·새 일정) 남은 step을 적용하지 않는다.
  isLive: () => boolean;
  // 부를 때마다 최신 컨텍스트를 읽는다.
  getSnapshot: () => DamiSnapshot;
  setDayStartTimesByDay: (value: Record<number, string>) => void;
  updateItemPriority: (itemId: string, priority: Priority) => Promise<void>;
  updateItemStayMinutes: (itemId: string, minutes: number) => Promise<void>;
  getItemIdByContentId: () => Record<string, string>;
  // 이 대화에서 정한 값. 렌더를 기다리지 않은 지금 값을 읽는다.
  getDecided: () => Decided;
  setDecided: (value: Decided) => void;
}

export interface DamiApplyResult {
  bubble: DamiLocalMessage | null;
  change: { before: DamiSnapshot; after: DamiSnapshot } | null;
  // cancelled: 지역 변경을 취소했거나 적용 도중 대화가 리셋됨
  outcome: 'applied' | 'cancelled' | 'failed';
  // 끝까지 적용했을 때의 여행 상태와, 그 상태를 실제로 바꾼 action. 거르거나 값이 그대로인 것은 없다.
  landed?: {
    snapshot: DamiSnapshot;
    actions: DamiAction[];
    decidedBefore: Decided;
    decidedAfter: Decided;
  };
  // 이 대화에서 처음 정한 값이 있는지. 지난 여행과 같은 값이면 change가 null이어도 true다.
  newlyDecided?: boolean;
}

// 바구니는 한 지역만 담는다. regionId(이 턴의 지역 step까지 반영한 지금 지역)와 다른 장소는 거른다.
// 담은 장소(added)와 거른 장소(dropped)를 돌려준다.
async function addPlacesInRegion(
  contentIds: string[],
  regionId: string | null,
  deps: DamiApplyDeps,
): Promise<{ added: Content[]; dropped: Content[] }> {
  const contents = await deps.resolveContents(contentIds);
  // 상세를 받는 사이에 리셋됐으면 새 사용자·새 일정의 바구니에 담지 않는다.
  if (!deps.isLive()) return { added: [], dropped: [] };
  const inRegion = contents.filter((c) => c.regionId === regionId);
  if (inRegion.length) await deps.addPlaces(inRegion);
  return { added: inRegion, dropped: contents.filter((c) => c.regionId !== regionId) };
}

async function updateItems(
  contentIds: string[],
  deps: DamiApplyDeps,
  update: (itemId: string) => Promise<void>,
) {
  const itemIds = deps.getItemIdByContentId();
  for (const contentId of contentIds) {
    const itemId = itemIds[contentId];
    if (itemId) await update(itemId);
  }
}

async function applyStep(
  step: Exclude<DamiStep, { kind: 'addPlaces' | 'departTime' }>,
  deps: DamiApplyDeps,
) {
  switch (step.kind) {
    case 'region':
      return deps.setTripRegion(step.regionId);
    case 'tripDate':
      return deps.handleChangeTripDate({
        startDate: step.startDate,
        nights: step.nights,
        durationType: toDurationType(step.nights),
      });
    case 'companion':
      return deps.setCompanion(step.companion);
    case 'styles':
      return deps.setStylePrefs(step.styles);
    case 'travelModes':
      return deps.setTravelModes(step.modes);
    case 'removePlaces':
      return deps.removePlaces(step.contentIds);
    case 'priority':
      return updateItems(step.contentIds, deps, (id) => deps.updateItemPriority(id, step.priority));
    case 'stayMinutes':
      return updateItems(step.contentIds, deps, (id) =>
        deps.updateItemStayMinutes(id, step.minutes),
      );
  }
}

const isNewlyDecided = (before: Decided, after: Decided) =>
  (Object.keys(after) as DecidedKey[]).some((key) => after[key] && !before[key]);

// 지역 변경 확인은 그 턴 전체에 걸린다. 취소하면 어떤 step도 적용하지 않는다.
// 돌려주는 말풍선이 있으면 화면에 띄운다(취소·실패·다른 지역 장소 거름).
// change는 적용 직전·직후 여행 상태다. 취소·실패·리셋이거나 바뀐 것이 없으면 null이다.
export async function applyDamiReply(
  reply: Pick<DamiReply, 'actions'>,
  deps: DamiApplyDeps,
): Promise<DamiApplyResult> {
  let regionId = deps.current.regionId;
  const dropped: Content[] = [];
  const landedActions: DamiAction[] = [];
  let before: DamiSnapshot;
  let after: DamiSnapshot;
  let decidedBefore: Decided | null = null;
  try {
    // 계획 단계 오류(깨진 actions)도 적용 실패로 보여 준다. 대화 실패로 번지면 다시 보내기로 같은 턴이 또 쌓인다.
    const { needsRegionConfirm, steps, sources } = planDamiActions(reply.actions, deps.current);
    const region = steps.find((step) => step.kind === 'region');
    if (needsRegionConfirm && region) {
      const info: RegionChangeInfo = {
        from: regionNameOf(regionId),
        to: regionNameOf(region.regionId) ?? region.regionId,
        count: deps.getSnapshot().basketItems.length,
      };
      if (!(await deps.confirmRegionChange(info))) {
        return { bubble: keptBubble(info), change: null, outcome: 'cancelled' };
      }
    }
    // 확인 알림 동안 사용자가 바꾼 것까지 "이전"에 담는다.
    before = deps.getSnapshot();
    decidedBefore = deps.getDecided();
    after = before;
    // 지역·날짜 step은 일차별 시작 시각을 비운다. 그 비운 값은 아직 컨텍스트에 안 보일 수 있어 굴린 값을 쓴다.
    let clearedTimes = false;
    for (const [index, step] of steps.entries()) {
      if (!deps.isLive()) return { bubble: null, change: null, outcome: 'cancelled' };
      if (step.kind === 'addPlaces') {
        const result = await addPlacesInRegion(step.contentIds, regionId, deps);
        dropped.push(...result.dropped);
        const added = nextSnapshot(after, step, result.added);
        if (diffSnapshots(after, added).length) landedActions.push(sources[index]);
        after = added;
        continue;
      }
      const next = nextSnapshot(after, step);
      // 동행은 말로 들은 것("친구들과")만 지울 수도 있어 여행 상태로는 알 수 없다.
      if (step.kind === 'companion' || diffSnapshots(after, next).length) {
        landedActions.push(sources[index]);
      }
      if (step.kind === 'departTime') {
        deps.setDayStartTimesByDay(
          clearedTimes
            ? next.dayStartTimesByDay
            : { ...deps.getSnapshot().dayStartTimesByDay, 1: step.time },
        );
      } else {
        await applyStep(step, deps);
      }
      after = next;
      if (step.kind === 'region') regionId = step.regionId;
      if (step.kind === 'region' || step.kind === 'tripDate') clearedTimes = true;
    }
    // 마지막 step을 저장하는 사이에 리셋됐으면 새 대화에 이어서 묻지 않게 한다.
    if (!deps.isLive()) return { bubble: null, change: null, outcome: 'cancelled' };
  } catch (error) {
    console.warn('[dami] action 적용 실패', error);
    // 적용에 쓴 setter가 남긴 표시를 지운다. 그사이 리셋됐으면 새 대화의 값이라 건드리지 않는다.
    if (decidedBefore && deps.isLive()) deps.setDecided(decidedBefore);
    return { bubble: failedBubble(), change: null, outcome: 'failed' };
  }
  // 값이 전과 같아 step으로 만들지 않은 action도 사용자가 정한 것이다.
  const decided = decidedAfter(decidedBefore, reply.actions, after);
  deps.setDecided(decided);
  return {
    bubble: dropped.length ? otherRegionBubble(dropped, regionId) : null,
    change: diffSnapshots(before, after).length ? { before, after } : null,
    outcome: 'applied',
    landed: { snapshot: after, actions: landedActions, decidedBefore, decidedAfter: decided },
    newlyDecided: isNewlyDecided(decidedBefore, decided),
  };
}

export interface DamiUndoDeps {
  getState: () => DamiChatState;
  dispatch: (event: DamiChatEvent) => DamiChatState;
  // 누른 순간의 최신 여행 상태
  getSnapshot: () => DamiSnapshot;
  // decided를 주면 정한 값도 함께 되돌린다.
  restore: (s: DamiSnapshot, decided?: Decided) => Promise<void>;
}

// 지금 상태가 카드의 "이후"와 같을 때만 "이전"을 통째로 복원한다. 사용자가 그 뒤에 손으로 바꾼 것을 덮지 않는다.
export async function undoDamiChange(reply: DamiReply, deps: DamiUndoDeps) {
  const state = deps.getState();
  const latest = latestChange(state.messages);
  if (state.pending || latest?.reply !== reply || latest.change.undo !== 'available') return;
  const { epoch } = state;
  if (deps.dispatch({ type: 'undo-start' }) === state) return;
  const { before, after, noteAfter, decidedBefore } = latest.change;
  try {
    if (!sameSnapshot(deps.getSnapshot(), after) || state.companionNote !== noteAfter) {
      deps.dispatch({ type: 'undo-state', epoch, reply, undo: 'changed' });
      return;
    }
    try {
      await (decidedBefore ? deps.restore(before, decidedBefore) : deps.restore(before));
    } catch (error) {
      console.warn('[dami] 되돌리기 실패', error);
      deps.dispatch({ type: 'undo-state', epoch, reply, undo: 'failed' });
      return;
    }
    deps.dispatch({ type: 'undo-state', epoch, reply, undo: 'undone' });
  } finally {
    deps.dispatch({ type: 'settle', epoch });
  }
}

// 부품이 그리는 여행 값. 활성 surface는 이 값을 실시간으로, 다음 메시지를 보낼 때 동결 스냅숏으로 쓴다.
export function toSurfaceValues(app: {
  tripDate: TripDate | null;
  companion: CompanionType | null;
  travelModes: TravelMode[];
  basketItems: BasketItem[];
}): DamiSurfaceValues {
  return {
    tripDate: app.tripDate
      ? { startDate: toDateString(app.tripDate.startDate), nights: app.tripDate.nights }
      : null,
    companion: app.companion,
    travelModes: [...app.travelModes],
    basket: app.basketItems.map((item) => ({
      contentId: item.contentId,
      title: item.title ?? '',
      thumbnailUrl: item.thumbnailUrl ?? null,
      desiredStayMinutes: item.desiredStayMinutes ?? null,
    })),
  };
}

export interface DamiSurfaceDeps {
  getState: () => DamiChatState;
  dispatch: (event: DamiChatEvent) => DamiChatState;
  apply: (actions: DamiAction[], epoch: number) => Promise<DamiApplyResult>;
  // 적용한 값이 컨텍스트(appRef)에 보일 때까지 기다린다. 그 전에 락을 풀면 다음 조작의 "이전"이 옛 값이 된다.
  waitForCommit: () => Promise<void>;
}

type DamiRecordDeps = Pick<DamiSurfaceDeps, 'getState' | 'dispatch' | 'apply'>;

// action을 적용하고 그 답의 변경 카드·안내 말풍선에 남긴다. 담이 답과 부품 조작이 함께 쓴다.
// learned: 이번 답으로 알게 된, 고를 말에 없는 동행. 앱의 동행이 정해져 있으면 버린다.
async function applyAndRecord(
  reply: DamiReply,
  actions: DamiAction[],
  epoch: number,
  deps: DamiRecordDeps,
  learned?: { note: string | null; hasCompanion: () => boolean },
): Promise<DamiApplyResult> {
  const noteBefore = deps.getState().companionNote;
  const result = await deps.apply(actions, epoch);
  const { bubble, landed } = result;
  // 정하지 않고 남아 있는 지난 여행의 동행은 없는 것으로 본다.
  const hasCompanion = landed
    ? landed.decidedAfter.companion && landed.snapshot.companion !== null
    : learned?.hasCompanion();
  // 지역 변경을 그만둔 턴은 하나도 적용하지 않으므로 그 말에서 들은 동행도 버린다.
  if (learned?.note && !hasCompanion && result.outcome !== 'cancelled') {
    deps.dispatch({ type: 'note', epoch, note: learned.note });
  }
  // 말로 들은 동행만 바뀐 턴도 카드로 알리고 되돌릴 수 있게 한다.
  const change =
    result.change ?? (landed ? { before: landed.snapshot, after: landed.snapshot } : null);
  const card =
    change &&
    createDamiChange({
      ...change,
      decidedBefore: landed?.decidedBefore,
      decidedAfter: landed?.decidedAfter,
      noteBefore,
      noteAfter: deps.getState().companionNote,
      actions: landed?.actions ?? [],
    });
  if (card) deps.dispatch({ type: 'change', epoch, reply, change: card });
  if (bubble) deps.dispatch({ type: 'local', epoch, message: bubble });
  return result;
}

export interface DamiTurnDeps extends DamiRecordDeps {
  isLive: (epoch: number) => boolean;
  request: (input: {
    message: string;
    history: DamiHistoryTurn[];
    companionNote: string | null;
    mapView: DamiMapView | null;
  }) => Promise<DamiReply>;
  // 이 대화에서 앱의 동행(고를 말)을 정했는지. 부를 때의 최신 값이다.
  hasCompanion: () => boolean;
  // 지금 여행 지역
  regionId: () => string | null;
  isGuest: () => boolean;
}

// 한 턴: 보내고, 답을 붙이고, action을 적용한다. send·retry 공통.
// 리듀서가 상태를 바꾸지 않으면(pending 등) 아무것도 보내지 않는다.
export async function runDamiTurn(
  event: Extract<DamiChatEvent, { type: 'send' | 'retry' }>,
  text: string,
  mapView: DamiMapView | null,
  deps: DamiTurnDeps,
): Promise<void> {
  const before = deps.getState();
  if (deps.dispatch(event) === before) return;
  const { epoch, turns: history } = before;
  try {
    // 바구니 탭 등에서 동행을 골랐으면 전에 들은 말은 더는 맞지 않는다.
    if (deps.hasCompanion()) deps.dispatch({ type: 'note', epoch, note: null });
    const { companionNote } = deps.getState();
    const reply = await deps.request({ message: text, history, companionNote, mapView });
    if (!deps.isLive(epoch)) return;
    deps.dispatch({ type: 'reply', epoch, text, reply, regionId: deps.regionId() });
    await applyAndRecord(reply, reply.actions, epoch, deps, {
      note: reply.companionNote,
      hasCompanion: deps.hasCompanion,
    });
  } catch (error) {
    deps.dispatch({
      type: 'local',
      epoch,
      message: damiErrorBubble(error, text, deps.isGuest(), mapView),
    });
  } finally {
    deps.dispatch({ type: 'settle', epoch });
  }
}

// 날짜·동행 부품 조작. 담이 답과 같은 적용 경로를 타고, 그 답의 변경 카드 한 장에 합쳐진다.
// 활성 surface가 아니거나 다른 일을 하는 중이면 아무것도 적용하지 않는다(지난 부품으로 어긋난 값 적용 방지).
// 여행 상태가 바뀌었거나 지난 여행과 같은 값으로 정했으면 true. 그사이 대화가 리셋됐으면 이어서 말하지 않게 false.
export async function applySurfaceActions(
  reply: DamiReply,
  actions: DamiAction[],
  deps: DamiSurfaceDeps,
): Promise<boolean> {
  const state = deps.getState();
  if (state.pending || activeSurfaceReply(state.messages) !== reply) return false;
  const { epoch } = state;
  if (deps.dispatch({ type: 'surface-start' }) === state) return false;
  try {
    const { bubble, change, newlyDecided } = await applyAndRecord(reply, actions, epoch, deps);
    const landed = change !== null || newlyDecided === true;
    // 바뀐 것이 없으면 새 렌더가 없어 커밋을 기다리면 대기 상한만큼 채팅이 잠긴다.
    if (landed || bubble) await deps.waitForCommit();
    return landed && deps.getState().epoch === epoch;
  } finally {
    deps.dispatch({ type: 'settle', epoch });
  }
}

// 조건 칩 고치기. 담이 말도 변경 카드도 없이 여행 상태만 바꾼다.
// 지역(region)·날짜(startDate)가 null인 action은 그 조건을 뺀다. 담이 답에서는 그런 action을 무시한다.
// 바뀐 조건으로 이어서 물어도 되면 true, 기다리는 중·지역 변경 취소·실패·리셋이면 false.
export async function applyConditionActions(
  actions: DamiAction[],
  deps: DamiSurfaceDeps & {
    getSnapshot: () => DamiSnapshot;
    restore: (s: DamiSnapshot) => Promise<void>;
  },
): Promise<boolean> {
  const state = deps.getState();
  if (state.pending) return false;
  const { epoch } = state;
  if (deps.dispatch({ type: 'surface-start' }) === state) return false;
  try {
    const cleared = withoutConditions(deps.getSnapshot(), actions);
    if (cleared) {
      await deps.restore(cleared);
      await deps.waitForCommit();
    }
    const { bubble, change, outcome, newlyDecided } = await deps.apply(actions, epoch);
    // 취소는 사용자가 방금 고른 것이라 말하지 않는다.
    if (outcome === 'failed' && bubble) deps.dispatch({ type: 'local', epoch, message: bubble });
    if (change || newlyDecided) await deps.waitForCommit();
    return outcome === 'applied' && deps.getState().epoch === epoch;
  } catch (error) {
    console.warn('[dami] 조건 바꾸기 실패', error);
    deps.dispatch({ type: 'local', epoch, message: failedBubble() });
    return false;
  } finally {
    deps.dispatch({ type: 'settle', epoch });
  }
}

// 조건을 바꾸고 이어서 보내는 말이 지난 답의 칩을 바꾸기 전 값으로 얼리도록, 그 값을 잠깐 들고 있는다.
export function createConditionHold() {
  let held: DamiConditionState | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  return {
    held: () => held,
    during: async (before: DamiConditionState, change: () => Promise<boolean>) => {
      const applied = await change();
      if (applied) {
        held = before;
        // 앞서 건 타이머가 새로 잡은 값을 지우지 않게 한다.
        clearTimeout(timer);
        // 호출부가 곧바로 보내지 않으면 버린다. 그때 마지막 답은 지금 상태를 따른다.
        timer = setTimeout(() => {
          held = null;
        }, 0);
      }
      return applied;
    },
  };
}

// 다음 렌더 커밋(notifyCommit)이나 timeoutMs 중 먼저 오는 쪽에서 wait()를 푼다.
// 풀린 대기는 목록에서 빼고 타이머를 지운다. dispose는 남은 타이머를 지우고 대기를 모두 푼다(다시 쓸 수 있다).
export function createCommitWaiter(timeoutMs: number) {
  type Waiter = { resolve: () => void; timer: ReturnType<typeof setTimeout> };
  let waiters: Waiter[] = [];
  const notifyCommit = () => {
    const pending = waiters;
    waiters = [];
    for (const w of pending) {
      clearTimeout(w.timer);
      w.resolve();
    }
  };
  return {
    wait: () =>
      new Promise<void>((resolve) => {
        const waiter: Waiter = {
          resolve,
          timer: setTimeout(() => {
            waiters = waiters.filter((w) => w !== waiter);
            resolve();
          }, timeoutMs),
        };
        waiters.push(waiter);
      }),
    notifyCommit,
    dispose: notifyCommit,
    pendingCount: () => waiters.length,
  };
}

// 채팅 카드의 ＋도 같은 확인을 쓴다.
export const confirmRegionChange = ({ from, to, count, placeName }: RegionChangeInfo) =>
  new Promise<boolean>((resolve) => {
    const places = `${from ? `${from} ` : ''}장소 ${count}곳이 비워져요.`;
    Alert.alert(
      `${withRo(to)} ${placeName ? '바꾸고 담을까요?' : '바꿀까요?'}`,
      placeName
        ? `바구니는 한 지역만 담을 수 있어요. ${withEulReul(placeName)} 담으면 ${places}`
        : `바구니에 담은 ${places}`,
      [
        { text: '그대로 두기', style: 'cancel', onPress: () => resolve(false) },
        { text: placeName ? '바꾸고 담기' : '바꾸기', onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });

export interface DamiSendOptions {
  mapView?: DamiMapView | null;
  // 동의까지 확인하고 보내기 바로 전에 부른다. 거절하면 부르지 않으므로 화면을 바꾸는 일은 여기서 한다.
  onStart?: () => void;
}

// 지금 나누는 대화 하나를 맡는다. 지난 대화의 저장과 목록은 useDamiTalks가 한다.
export function useDamiChat() {
  const app = useAppState();
  const trip = visibleTrip(app, app.decided);
  // 답이 오는 동안 바구니·조건이 바뀔 수 있어, 적용할 때는 최신 컨텍스트를 읽는다.
  const appRef = useRef(app);
  // 렌더가 커밋되어 appRef가 새 값을 보게 되면 풀어 줄 대기들(waitForCommit).
  const [commitWaiter] = useState(() => createCommitWaiter(COMMIT_WAIT_MS));
  useEffect(() => {
    appRef.current = app;
    commitWaiter.notifyCommit();
  });
  const [state, setState] = useState(createDamiChatState);
  // 같은 렌더에서 send가 두 번 불려도 두 번째가 pending을 보도록 상태를 ref로도 들고 있는다.
  const stateRef = useRef(state);
  // 화면이 내려간 뒤 끝난 적용·답의 dispatch와 새 커밋 대기를 막는다.
  // StrictMode·Fast Refresh는 cleanup 뒤 effect를 다시 돌리므로 effect 안에서 true로 되돌린다.
  // commitWaiter는 useState로 한 번만 만들어 바뀌지 않으니 마운트·언마운트에만 돈다.
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      commitWaiter.dispose();
    };
  }, [commitWaiter]);

  // 언마운트 뒤에는 상태를 바꾸지 않는다. 같은 상태를 돌려주므로 호출부는 "바뀌지 않음"으로 보고 멈춘다.
  const dispatch = (event: DamiChatEvent) => {
    if (!mountedRef.current) return stateRef.current;
    const next = reduceDamiChat(stateRef.current, event);
    stateRef.current = next;
    setState(next);
    return next;
  };

  // 컨텍스트가 대화를 리셋하면(로그아웃·새 일정) 말풍선을 비우고 새 epoch로 시작한다.
  // biome-ignore lint/correctness/useExhaustiveDependencies: damiEpoch가 바뀔 때만 리셋한다
  useEffect(() => {
    if (stateRef.current.epoch !== app.damiEpoch) dispatch({ type: 'reset', epoch: app.damiEpoch });
  }, [app.damiEpoch]);

  // 이 대화에서 앱의 동행을 정하면 전에 말로 들은 동행은 지운다. 남기면 동행을 지웠을 때 옛말이 다시 보인다.
  // biome-ignore lint/correctness/useExhaustiveDependencies: 동행과 들은 말이 바뀔 때만 본다
  useEffect(() => {
    const { companionNote, epoch } = stateRef.current;
    if (trip.companion && companionNote) dispatch({ type: 'note', epoch, note: null });
  }, [trip.companion, state.companionNote]);

  // 다음 렌더 커밋 뒤에 풀린다. 렌더가 없으면(같은 값으로 setState) COMMIT_WAIT_MS 뒤에 푼다.
  // 언마운트 뒤에는 기다릴 렌더가 없으니 타이머를 만들지 않고 바로 푼다.
  const waitForCommit = () => (mountedRef.current ? commitWaiter.wait() : Promise.resolve());

  // 화면이 내려가 appRef가 멈춰도 ref로 최신 epoch를 읽는다. 리셋됐으면 action을 적용하지 않는다.
  const isLiveAt = (epoch: number) => () => appRef.current.getDamiEpoch() === epoch;

  // 담이 답과 부품 조작이 같은 적용 경로를 쓴다. 부를 때의 최신 컨텍스트를 읽는다.
  const makeApplyDeps = (epoch: number): DamiApplyDeps => {
    const latest = appRef.current;
    return {
      ...latest,
      // 바구니를 비울지 확인해야 해서 정하지 않은 값도 그대로 준다.
      current: {
        regionId: latest.selectedRegions[0] ?? null,
        hasBasketItems: latest.hasBasketItems,
        tripDate: latest.tripDate,
      },
      confirmRegionChange,
      // 부품·대화로 동행을 정하거나 지우면 전에 말로 들은 동행은 지운다.
      setCompanion: (value) => {
        latest.setCompanion(value);
        dispatch({ type: 'note', epoch, note: null });
      },
      isLive: isLiveAt(epoch),
      resolveContents: (ids) => resolveContents(ids, stateRef.current.messages),
      getSnapshot: () => appRef.current.damiSnapshot,
      getItemIdByContentId: () => appRef.current.itemIdByContentId,
    };
  };

  const [conditionHold] = useState(createConditionHold);
  // 담이에게 보이는 지금 여행. 값과 정한 표시가 어긋나지 않게 둘 다 커밋된 것을 쓴다.
  const tripNow = () => visibleTrip(appRef.current, appRef.current.decided);
  const conditionsNow = () => toConditionState(tripNow(), stateRef.current.companionNote);
  // 부품은 고른 뒤의 값으로, 조건 칩은 그 답을 고를 때의 값으로 얼린다.
  const freezeNow = () => ({
    freeze: toSurfaceValues(tripNow()),
    freezeConditions: conditionHold.held() ?? conditionsNow(),
  });

  const applyDeps = {
    getState: () => stateRef.current,
    dispatch,
    apply: (actions: DamiAction[], epoch: number) =>
      applyDamiReply({ actions }, makeApplyDeps(epoch)),
    waitForCommit,
  };

  const run = (
    event: Extract<DamiChatEvent, { type: 'send' | 'retry' }>,
    text: string,
    mapView: DamiMapView | null,
  ) =>
    runDamiTurn(event, text, mapView, {
      ...applyDeps,
      isLive: (epoch) => isLiveAt(epoch)(),
      hasCompanion: () => tripNow().companion !== null,
      regionId: () => appRef.current.selectedRegions[0] ?? null,
      isGuest: () => appRef.current.isGuest,
      request: ({ message, history, companionNote, mapView: view }) => {
        const a = tripNow();
        return sendDamiMessage({
          message,
          history,
          trip: buildDamiTrip({
            ...a,
            companionNote,
            basketItems: a.basketItems.map((item) => ({
              contentId: item.contentId,
              title: item.title ?? '',
              priority: item.priority,
              desiredStayMinutes: item.desiredStayMinutes ?? null,
            })),
          }),
          today: toDateString(new Date()),
          mapView: view,
        });
      },
    });

  // 담이에게 말하는 모든 길의 관문. 아직 동의하지 않았으면 먼저 묻는다.
  // 이미 동의했으면 기다리지 않아, 부른 그 자리에서 이어진다.
  const allowed = async (): Promise<boolean> => {
    if (stateRef.current.pending) return false;
    if (aiConsent.getState().granted) return true;
    const isLive = isLiveAt(appRef.current.getDamiEpoch());
    // 창이 떠 있는 사이에 로그아웃하거나 다른 말을 보냈으면 하려던 일이 맞지 않는다.
    return (await aiConsent.request('chat')) && isLive() && !stateRef.current.pending;
  };

  // 보냈으면 true. 거절했거나 다른 답을 기다리는 중이면 false라, 부른 쪽은 적던 글을 그대로 둔다.
  const start = async (begin: () => Promise<void>, onStart?: () => void): Promise<boolean> => {
    if (!aiConsent.getState().granted && !(await allowed())) return false;
    if (stateRef.current.pending) return false;
    onStart?.();
    begin().catch((error) => console.warn('[dami] 전송 실패', error));
    return true;
  };

  // 보낼 때 직전 활성 surface와 조건 칩을 동결한다(freezeNow).
  // mapView는 지도에서 물을 때만 준다. "이 근처"를 그 범위에서 찾는다.
  const send = async (text: string, { mapView = null, onStart }: DamiSendOptions = {}) =>
    text.trim() !== '' &&
    start(() => run({ type: 'send', text, ...freezeNow() }, text, mapView), onStart);

  const previewPlan = () => showPlanPreview(freezeNow(), applyDeps);

  // 실패 말풍선의 "다시 보내기". 사용자 말풍선을 새로 붙이지 않고, 처음 보낼 때의 지도 범위를 쓴다.
  const retry = async (message: DamiLocalMessage, onStart?: () => void) => {
    const failed = retryOf(message);
    if (!failed) return false;
    return start(
      () => run({ type: 'retry', message }, failed.text, failed.mapView ?? null),
      onStart,
    );
  };

  // 변경 카드의 "되돌리기". 가장 최근 카드에서만, 답을 기다리거나 되돌리는 중이 아닐 때만 돈다.
  const undo = (reply: DamiReply) =>
    undoDamiChange(reply, {
      getState: () => stateRef.current,
      dispatch,
      getSnapshot: () => appRef.current.damiSnapshot,
      restore: (s, decided) => appRef.current.restoreDamiSnapshot(s, decided),
    });

  // 날짜·동행 부품 조작. 그 답이 활성 surface이고 다른 일을 하는 중이 아닐 때만 적용한다.
  // 바꾼 값을 곧 담이에게 말하므로 바꾸기 전에 동의를 묻는다. 거절하면 고르기 전 그대로 둔다.
  const applyParts = async (reply: DamiReply, actions: DamiAction[]) =>
    (await allowed()) &&
    conditionHold.during(conditionsNow(), () => applySurfaceActions(reply, actions, applyDeps));

  // 조건 칩 고치기. 부품처럼 바꾸기 전에 동의를 묻고, 받은 뒤에 onStart를 부른다.
  const applyConditions = async (actions: DamiAction[], onStart?: () => void) => {
    if (!(await allowed())) return false;
    onStart?.();
    return conditionHold.during(conditionsNow(), () =>
      applyConditionActions(actions, {
        ...applyDeps,
        getSnapshot: () => appRef.current.damiSnapshot,
        restore: (s) => appRef.current.restoreDamiSnapshot(s),
      }),
    );
  };

  const conditionChipsOf = (message: Extract<DamiChatMessage, { role: 'dami' }>) =>
    replyConditionChips(message, state.messages, toConditionState(trip, state.companionNote));

  const showMissing = (missing: DamiMissing[]) => {
    if (missing.length) {
      dispatch({
        type: 'local',
        epoch: stateRef.current.epoch,
        message: missingBubble(missing, stateRef.current.lastReply),
      });
    }
  };

  const forgetMissing = () => {
    dispatch({ type: 'missing-filled' });
  };

  // 깃발. 신고 창을 열고, 접수되면 그 답에 표시한다.
  const report = ({ reply, reported }: Extract<DamiChatMessage, { role: 'dami' }>) => {
    if (reported) {
      reportSheet.notify(ALREADY_REPORTED);
      return;
    }
    const { epoch, messages } = stateRef.current;
    reportSheet.open({
      target: 'DAMI_REPLY',
      content: replyAiText(reply),
      question: questionBefore(messages, reply),
      onReported: () => dispatch({ type: 'reported', epoch, reply }),
    });
  };

  // 저장한 대화를 연다. epoch는 방금 resetDamiChat이 돌려준 새 세대다.
  const open = (epoch: number, talk: RestoredTalk) => {
    dispatch({ type: 'open', epoch, talk });
    const ids = [...mentionedPlaces(talk.messages).keys()];
    if (!ids.length) return;
    // 요약 API는 없는 장소를 빼고 준다. 확인하지 못하면 그대로 둔다.
    fetchContentSummaries(ids)
      .then((found) => {
        const known = new Set(found.map((content) => content.id));
        const gone = ids.filter((id) => !known.has(id));
        if (gone.length) dispatch({ type: 'gone', epoch, ids: gone });
      })
      .catch((error) => console.warn('[dami] 지난 추천 확인 실패', error));
  };

  return {
    messages: state.messages,
    turns: state.turns,
    epoch: state.epoch,
    goneIds: state.goneIds,
    // 렌더를 기다리지 않은 지금 값. 저장한 대화를 읽어 오는 사이에 보낸 말을 덮지 않게 한다.
    isPending: () => stateRef.current.pending,
    waitForCommit,
    open,
    pending: state.pending,
    awaitingReply: state.awaitingReply,
    allowed,
    send,
    retry,
    previewPlan,
    undo,
    applyParts,
    applyConditions,
    conditionChipsOf,
    showMissing,
    forgetMissing,
    report,
    lastReply: state.lastReply,
    companionNote: state.companionNote,
  };
}
