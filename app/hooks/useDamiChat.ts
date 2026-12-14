// biome-ignore-all lint/style/useNamingConvention: MISSING_LABEL 키가 서버 enum 이름(대문자)을 그대로 따른다

import { useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { useAppState } from '../contexts/AppStateContext';
import { toErrorMessage } from '../services/apiError';
import { fetchContentSummaries } from '../services/contentService';
import { planDamiActions } from '../services/damiActions';
import { buildDamiTrip, sendDamiMessage } from '../services/damiService';
import type { CompanionType, StylePreference } from '../types/companion';
import type { Content } from '../types/content';
import type { DamiHistoryTurn, DamiMissing, DamiMood, DamiReply, DamiStep } from '../types/dami';
import type { TravelMode } from '../types/itinerary';
import type { Priority } from '../types/priority';
import type { TripDate } from '../types/trip';
import {
  canUndo,
  type DamiChangeRow,
  type DamiSnapshot,
  diffSnapshots,
  nextSnapshot,
  sameSnapshot,
} from '../utils/damiChanges';
import { toDateString, toDurationType } from '../utils/tripDate';

const MAX_TURNS = 20;
const LOGIN_HINT = '로그인하면 더 대화할 수 있어요.';
const KEEP_BASKET = '바꾸지 않았어요. 지금 바구니를 그대로 둘게요.';
const APPLY_FAILED = '바꾸는 중에 문제가 생겼어요. 바구니에서 확인해 주세요.';
const OTHER_REGION = '지금 지역과 다른 곳은 담지 않았어요.';
const UNKNOWN_ERROR = '잠시 후 다시 보내 주세요.';
const MISSING_LABEL: Record<DamiMissing, string> = {
  REGION: '어느 지역으로 갈지',
  TRIP_DATE: '언제, 며칠 갈지',
  PLACES: '가 볼 곳 두 곳 이상',
};

// 로컬 말풍선에 붙는 버튼. explore는 직접 담기(탐색), retry는 같은 문장 다시 보내기다.
export type DamiLocalAction = { kind: 'explore' } | { kind: 'retry'; text: string };

export interface DamiLocalMessage {
  role: 'dami-local';
  text: string;
  mood: DamiMood;
  actions: DamiLocalAction[];
}

// 한 턴의 action이 바꾼 여행 상태. undo: available 되돌릴 수 있음, stayLimit 머무는 시간 제약으로 불가,
// undone 되돌림, changed 그 뒤로 상태가 바뀌어 거절, failed 복원 실패.
export interface DamiChange {
  rows: DamiChangeRow[];
  before: DamiSnapshot;
  after: DamiSnapshot;
  undo: 'available' | 'stayLimit' | 'undone' | 'changed' | 'failed';
}

export type DamiChatMessage =
  | { role: 'user'; text: string }
  | { role: 'dami'; reply: DamiReply; change?: DamiChange }
  | DamiLocalMessage;

export interface DamiChatState {
  messages: DamiChatMessage[];
  // 서버에 보낼 이전 턴. 답을 받은 턴만 쌓는다 — 실패한 문장을 다시 보내도 중복되지 않는다.
  turns: DamiHistoryTurn[];
  pending: boolean;
  lastReply: DamiReply | null;
  // 로그아웃·새 일정으로 대화를 비울 때마다 1씩 오른다. 그 전에 보낸 요청의 답은 버린다.
  epoch: number;
}

export type DamiChatEvent =
  | { type: 'send'; text: string }
  | { type: 'reply'; epoch: number; text: string; reply: DamiReply }
  | { type: 'local'; epoch: number; message: DamiLocalMessage }
  | { type: 'retry'; message: DamiLocalMessage }
  | { type: 'change'; epoch: number; reply: DamiReply; change: DamiChange }
  | { type: 'undo-state'; epoch: number; reply: DamiReply; undo: DamiChange['undo'] }
  | { type: 'undo-start' }
  | { type: 'settle'; epoch: number }
  | { type: 'reset'; epoch: number };

export const createDamiChatState = (): DamiChatState => ({
  messages: [],
  turns: [],
  pending: false,
  lastReply: null,
  epoch: 0,
});

export const retryTextOf = (message: DamiLocalMessage) =>
  message.actions.find((a) => a.kind === 'retry')?.text;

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

// 변경 카드도 "다시 보내기"처럼 가장 최근 것만, 그 뒤로 사용자가 말하지 않았을 때만 되돌릴 수 있다.
export function latestChange(
  messages: DamiChatMessage[],
): { role: 'dami'; reply: DamiReply; change: DamiChange } | undefined {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.role === 'user') return undefined;
    if (m.role === 'dami' && m.change) return { ...m, change: m.change };
  }
  return undefined;
}

// 'send'·'retry'가 상태를 바꾸지 않으면(같은 객체) 보내지 않는다. 답을 기다리는 중의 두 번째 전송을 막는다.
// 'reply'·'local'·'settle'은 보낸 때의 epoch를 싣는다. 그사이 대화가 리셋됐으면 버린다.
export function reduceDamiChat(state: DamiChatState, event: DamiChatEvent): DamiChatState {
  if ('epoch' in event && event.type !== 'reset' && event.epoch !== state.epoch) return state;
  switch (event.type) {
    case 'send':
      if (state.pending || !event.text.trim()) return state;
      return {
        ...state,
        pending: true,
        messages: [...state.messages, { role: 'user', text: event.text }],
      };
    // 사용자 말풍선은 처음 보낼 때 이미 있다. 실패 말풍선만 지우고 같은 문장을 다시 보낸다.
    case 'retry':
      if (state.pending || !retryTextOf(event.message)) return state;
      return {
        ...state,
        pending: true,
        messages: state.messages.filter((m) => m !== event.message),
      };
    case 'reply': {
      const turn: DamiHistoryTurn = {
        user: event.text,
        dami: event.reply.text,
        places: event.reply.places.map(({ content }) => ({
          contentId: content.id,
          title: content.name,
          region: content.regionId.toUpperCase(),
        })),
      };
      return {
        ...state,
        messages: [...state.messages, { role: 'dami', reply: event.reply }],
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
          m.role === 'dami' && m.reply === event.reply ? { ...m, change: event.change } : m,
        ),
      };
    case 'undo-state':
      return {
        ...state,
        messages: state.messages.map((m) =>
          m.role === 'dami' && m.reply === event.reply && m.change
            ? { ...m, change: { ...m.change, undo: event.undo } }
            : m,
        ),
      };
    // 되돌리는 동안 pending을 잡아 send·retry와 두 번째 되돌리기를 막는다. 끝은 'settle'.
    case 'undo-start':
      return state.pending ? state : { ...state, pending: true };
    case 'settle':
      return { ...state, pending: false };
    case 'reset':
      return { ...createDamiChatState(), epoch: event.epoch };
  }
}

// apiClient 인터셉터가 toApiError로 code·message를 얹어 reject한다. code가 없으면 코드 버그라 문구를 감춘다.
export function damiErrorBubble(error: unknown, text: string, isGuest: boolean): DamiLocalMessage {
  const retry: DamiLocalAction = { kind: 'retry', text };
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
      return bubble(isGuest ? `${message}\n${LOGIN_HINT}` : message, [explore]);
    case 'DAMI_TIMEOUT':
    case 'DAMI_PROVIDER_FAILED':
      return bubble(message, [retry, explore]);
    case 'NETWORK_ERROR':
      return bubble(message, [retry]);
    default:
      return bubble(message, []);
  }
}

export const missingSentence = (missing: DamiMissing[]) =>
  `일정을 만들려면 ${missing.map((m) => MISSING_LABEL[m]).join(', ')}만 알려 주세요.`;

// 이번·이전 턴 카드에 있는 장소는 다시 받지 않는다. 결과는 ids 순서를 따른다.
export async function resolveContents(
  ids: string[],
  messages: DamiChatMessage[],
): Promise<Content[]> {
  const known = new Map<string, Content>();
  for (const message of messages) {
    if (message.role === 'dami') {
      for (const { content } of message.reply.places) known.set(content.id, content);
    }
  }
  const missing = ids.filter((id) => !known.has(id));
  if (missing.length) {
    for (const content of await fetchContentSummaries(missing)) known.set(content.id, content);
  }
  return ids.flatMap((id) => known.get(id) ?? []);
}

export interface DamiApplyDeps {
  current: { regionId: string | null; hasBasketItems: boolean; tripDate: TripDate | null };
  confirmRegionChange: () => Promise<boolean>;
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
}

export interface DamiApplyResult {
  bubble: DamiLocalMessage | null;
  change: { before: DamiSnapshot; after: DamiSnapshot } | null;
}

// 바구니는 한 지역만 담는다. regionId(이 턴의 지역 step까지 반영한 지금 지역)와 다른 장소는 거른다.
// 담은 장소(added)와 거른 장소가 있는지(dropped)를 돌려준다.
async function addPlacesInRegion(
  contentIds: string[],
  regionId: string | null,
  deps: DamiApplyDeps,
): Promise<{ added: Content[]; dropped: boolean }> {
  const contents = await deps.resolveContents(contentIds);
  // 상세를 받는 사이에 리셋됐으면 새 사용자·새 일정의 바구니에 담지 않는다.
  if (!deps.isLive()) return { added: [], dropped: false };
  const inRegion = contents.filter((c) => c.regionId === regionId);
  if (inRegion.length) await deps.addPlaces(inRegion);
  return { added: inRegion, dropped: inRegion.length < contents.length };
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

// 지역 변경 확인은 그 턴 전체에 걸린다. 취소하면 어떤 step도 적용하지 않는다.
// 돌려주는 말풍선이 있으면 화면에 띄운다(취소·실패·다른 지역 장소 거름).
// change는 적용 직전·직후 여행 상태다. 취소·실패·리셋이거나 바뀐 것이 없으면 null이다.
export async function applyDamiReply(
  reply: DamiReply,
  deps: DamiApplyDeps,
): Promise<DamiApplyResult> {
  let regionId = deps.current.regionId;
  let dropped = false;
  let before: DamiSnapshot;
  let after: DamiSnapshot;
  try {
    // 계획 단계 오류(깨진 actions)도 적용 실패로 보여 준다. 대화 실패로 번지면 다시 보내기로 같은 턴이 또 쌓인다.
    const { needsRegionConfirm, steps } = planDamiActions(reply.actions, deps.current);
    if (needsRegionConfirm && !(await deps.confirmRegionChange())) {
      return {
        bubble: { role: 'dami-local', mood: 'neutral', text: KEEP_BASKET, actions: [] },
        change: null,
      };
    }
    // 확인 알림 동안 사용자가 바꾼 것까지 "이전"에 담는다.
    before = deps.getSnapshot();
    after = before;
    // 지역·날짜 step은 일차별 시작 시각을 비운다. 그 비운 값은 아직 컨텍스트에 안 보일 수 있어 굴린 값을 쓴다.
    let clearedTimes = false;
    for (const step of steps) {
      if (!deps.isLive()) return { bubble: null, change: null };
      if (step.kind === 'addPlaces') {
        const result = await addPlacesInRegion(step.contentIds, regionId, deps);
        dropped = result.dropped || dropped;
        after = nextSnapshot(after, step, result.added);
        continue;
      }
      const next = nextSnapshot(after, step);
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
  } catch (error) {
    console.warn('[dami] action 적용 실패', error);
    return {
      bubble: { role: 'dami-local', mood: 'sad', text: APPLY_FAILED, actions: [] },
      change: null,
    };
  }
  return {
    bubble: dropped
      ? { role: 'dami-local', mood: 'neutral', text: OTHER_REGION, actions: [] }
      : null,
    change: diffSnapshots(before, after).length ? { before, after } : null,
  };
}

export interface DamiUndoDeps {
  getState: () => DamiChatState;
  dispatch: (event: DamiChatEvent) => DamiChatState;
  // 누른 순간의 최신 여행 상태
  getSnapshot: () => DamiSnapshot;
  restore: (s: DamiSnapshot) => Promise<void>;
}

// 지금 상태가 카드의 "이후"와 같을 때만 "이전"을 통째로 복원한다. 사용자가 그 뒤에 손으로 바꾼 것을 덮지 않는다.
export async function undoDamiChange(reply: DamiReply, deps: DamiUndoDeps) {
  const state = deps.getState();
  const latest = latestChange(state.messages);
  if (state.pending || latest?.reply !== reply || latest.change.undo !== 'available') return;
  const { epoch } = state;
  if (deps.dispatch({ type: 'undo-start' }) === state) return;
  const { before, after } = latest.change;
  try {
    if (!sameSnapshot(deps.getSnapshot(), after)) {
      deps.dispatch({ type: 'undo-state', epoch, reply, undo: 'changed' });
      return;
    }
    try {
      await deps.restore(before);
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

// 채팅 카드의 ＋도 같은 확인을 쓴다.
export const confirmRegionChange = () =>
  new Promise<boolean>((resolve) => {
    Alert.alert(
      '지역을 바꿀까요?',
      '지역을 바꾸면 바구니가 비워져요.',
      [
        { text: '취소', style: 'cancel', onPress: () => resolve(false) },
        { text: '바꾸기', onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });

// 대화는 앱이 켜져 있는 동안 메모리에만 둔다.
export function useDamiChat() {
  const app = useAppState();
  // 답이 오는 동안 바구니·조건이 바뀔 수 있어, 적용할 때는 최신 컨텍스트를 읽는다.
  const appRef = useRef(app);
  useEffect(() => {
    appRef.current = app;
  });
  const [state, setState] = useState(createDamiChatState);
  // 같은 렌더에서 send가 두 번 불려도 두 번째가 pending을 보도록 상태를 ref로도 들고 있는다.
  const stateRef = useRef(state);

  const dispatch = (event: DamiChatEvent) => {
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

  // send·retry 공통. 리듀서가 상태를 바꾸지 않으면(pending 등) 아무것도 보내지 않는다.
  const run = async (event: DamiChatEvent, text: string) => {
    const before = stateRef.current;
    if (dispatch(event) === before) return;
    const { epoch } = before;
    // 화면이 내려가 appRef가 멈춰도 ref로 최신 epoch를 읽는다. 리셋됐으면 action을 적용하지 않는다.
    const isLive = () => appRef.current.getDamiEpoch() === epoch;
    try {
      const a = appRef.current;
      const reply = await sendDamiMessage({
        message: text,
        history: before.turns,
        trip: buildDamiTrip({
          ...a,
          basketItems: a.basketItems.map((item) => ({
            contentId: item.contentId,
            title: item.title ?? '',
            priority: item.priority,
            desiredStayMinutes: item.desiredStayMinutes ?? null,
          })),
        }),
        today: toDateString(new Date()),
      });
      if (!isLive()) return;
      dispatch({ type: 'reply', epoch, text, reply });
      const latest = appRef.current;
      const { bubble, change } = await applyDamiReply(reply, {
        ...latest,
        current: {
          regionId: latest.selectedRegions[0] ?? null,
          hasBasketItems: latest.hasBasketItems,
          tripDate: latest.tripDate,
        },
        confirmRegionChange,
        isLive,
        resolveContents: (ids) => resolveContents(ids, stateRef.current.messages),
        getSnapshot: () => appRef.current.damiSnapshot,
        getItemIdByContentId: () => appRef.current.itemIdByContentId,
      });
      if (change) {
        dispatch({
          type: 'change',
          epoch,
          reply,
          change: {
            ...change,
            rows: diffSnapshots(change.before, change.after),
            undo: canUndo(change.before, change.after) ? 'available' : 'stayLimit',
          },
        });
      }
      if (bubble) dispatch({ type: 'local', epoch, message: bubble });
    } catch (error) {
      dispatch({
        type: 'local',
        epoch,
        message: damiErrorBubble(error, text, appRef.current.isGuest),
      });
    } finally {
      dispatch({ type: 'settle', epoch });
    }
  };

  const send = (text: string) => run({ type: 'send', text }, text);

  // 실패 말풍선의 "다시 보내기". 사용자 말풍선을 새로 붙이지 않는다.
  const retry = (message: DamiLocalMessage) =>
    run({ type: 'retry', message }, retryTextOf(message) ?? '');

  // 변경 카드의 "되돌리기". 가장 최근 카드에서만, 답을 기다리거나 되돌리는 중이 아닐 때만 돈다.
  const undo = (reply: DamiReply) =>
    undoDamiChange(reply, {
      getState: () => stateRef.current,
      dispatch,
      getSnapshot: () => appRef.current.damiSnapshot,
      restore: (s) => appRef.current.restoreDamiSnapshot(s),
    });

  const showMissing = (missing: DamiMissing[]) => {
    if (missing.length) {
      dispatch({
        type: 'local',
        epoch: stateRef.current.epoch,
        message: {
          role: 'dami-local',
          mood: 'thinking',
          text: missingSentence(missing),
          actions: [],
        },
      });
    }
  };

  return {
    messages: state.messages,
    pending: state.pending,
    send,
    retry,
    undo,
    showMissing,
    lastReply: state.lastReply,
  };
}
