// biome-ignore-all lint/style/useNamingConvention: MISSING_LABEL 키가 서버 enum 이름(대문자)을 그대로 따른다

import { useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { useAppState } from '../contexts/AppStateContext';
import { toErrorMessage } from '../services/apiError';
import { fetchContentSummaries } from '../services/contentService';
import { planDamiActions } from '../services/damiActions';
import { buildDamiTrip, sendDamiMessage } from '../services/damiService';
import type { BasketItem } from '../types/basket';
import type { CompanionType, StylePreference } from '../types/companion';
import type { Content } from '../types/content';
import type {
  DamiAction,
  DamiHistoryTurn,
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
  canUndo,
  type DamiChangeRow,
  type DamiSnapshot,
  diffSnapshots,
  nextSnapshot,
  sameSnapshot,
} from '../utils/damiChanges';
import { toDateString, toDurationType } from '../utils/tripDate';

const MAX_TURNS = 20;
// 서버에 보낼 때 턴마다 장소를 12개까지만 싣는다(damiService의 MAX_HISTORY_PLACES와 같은 값).
// 비교한 두 곳을 앞에 두려면 자르기 전에 순서를 정해야 해서 여기서도 같은 상한을 쓴다.
const MAX_TURN_PLACES = 12;
// 부품 조작 뒤 다음 렌더 커밋을 기다리는 최대 시간. 같은 값으로 setState해 렌더가 없으면 이만큼 뒤에 푼다.
const COMMIT_WAIT_MS = 300;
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

// changes: 그 답에 붙은 변경 카드(담이 action 적용, 이어서 부품 조작 순). 되돌리기는 마지막 것만 된다.
// frozen: 그 답의 surface가 비활성이 될 때(다음 메시지를 보낼 때) 앱 상태 스냅숏. 지난 부품은 이 값으로 그린다.
export type DamiChatMessage =
  | { role: 'user'; text: string }
  | { role: 'dami'; reply: DamiReply; changes: DamiChange[]; frozen?: DamiSurfaceValues }
  | DamiLocalMessage;

export interface DamiChatState {
  messages: DamiChatMessage[];
  // 서버에 보낼 이전 턴. 답을 받은 턴만 쌓는다 — 실패한 문장을 다시 보내도 중복되지 않는다.
  turns: DamiHistoryTurn[];
  pending: boolean;
  // 서버 답을 기다리는 중(스켈레톤 표시). pending과 달리 답이 온 뒤 action 적용·되돌리기·부품 적용 중에는 false다.
  awaitingReply: boolean;
  lastReply: DamiReply | null;
  // 로그아웃·새 일정으로 대화를 비울 때마다 1씩 오른다. 그 전에 보낸 요청의 답은 버린다.
  epoch: number;
}

export type DamiChatEvent =
  | { type: 'send'; text: string; freeze?: DamiSurfaceValues }
  | { type: 'reply'; epoch: number; text: string; reply: DamiReply }
  | { type: 'local'; epoch: number; message: DamiLocalMessage }
  | { type: 'retry'; message: DamiLocalMessage }
  | { type: 'change'; epoch: number; reply: DamiReply; change: DamiChange }
  | { type: 'undo-state'; epoch: number; reply: DamiReply; undo: DamiChange['undo'] }
  | { type: 'undo-start' }
  | { type: 'surface-start' }
  | { type: 'settle'; epoch: number }
  | { type: 'reset'; epoch: number };

export const createDamiChatState = (): DamiChatState => ({
  messages: [],
  turns: [],
  pending: false,
  awaitingReply: false,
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
    if (m.role === 'dami' && m.changes.length) {
      return { role: 'dami', reply: m.reply, change: m.changes[m.changes.length - 1] };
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
  if ('epoch' in event && event.type !== 'reset' && event.epoch !== state.epoch) return state;
  switch (event.type) {
    // 보내는 순간 직전 활성 surface를 그때 앱 상태로 동결한다. 이미 동결된 값은 덮지 않는다.
    case 'send': {
      if (state.pending || !event.text.trim()) return state;
      const { freeze } = event;
      const active = freeze ? activeSurfaceIndex(state.messages) : -1;
      const messages = state.messages.map((m, i) =>
        i === active && m.role === 'dami' && !m.frozen ? { ...m, frozen: freeze } : m,
      );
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
        messages: [...state.messages, { role: 'dami', reply: event.reply, changes: [] }],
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
            ? { ...m, changes: [...m.changes, event.change] }
            : m,
        ),
      };
    // 되돌리기는 그 답의 마지막 변경에만 걸린다.
    case 'undo-state':
      return {
        ...state,
        messages: state.messages.map((m) =>
          m.role === 'dami' && m.reply === event.reply && m.changes.length
            ? {
                ...m,
                changes: m.changes.map((c, i) =>
                  i === m.changes.length - 1 ? { ...c, undo: event.undo } : c,
                ),
              }
            : m,
        ),
      };
    // 되돌리거나 부품 조작을 적용하는 동안 pending을 잡아 send·retry와 두 번째 조작을 막는다. 끝은 'settle'.
    case 'undo-start':
    case 'surface-start':
      return state.pending ? state : { ...state, pending: true };
    case 'settle':
      return { ...state, pending: false, awaitingReply: false };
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
    case 'TOKEN_REFRESH_FAILED':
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
      for (const { content } of Object.values(message.reply.surface?.places ?? {})) {
        known.set(content.id, content);
      }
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

// 날짜·동행 부품 조작. 담이 답과 같은 적용 경로를 타고, 변경 카드는 그 surface의 답에 덧붙는다.
// 활성 surface가 아니거나 다른 일을 하는 중이면 아무것도 적용하지 않는다(지난 부품으로 어긋난 값 적용 방지).
export async function applySurfaceActions(
  reply: DamiReply,
  actions: DamiAction[],
  deps: DamiSurfaceDeps,
): Promise<void> {
  const state = deps.getState();
  if (state.pending || activeSurfaceReply(state.messages) !== reply) return;
  const { epoch } = state;
  if (deps.dispatch({ type: 'surface-start' }) === state) return;
  try {
    const { bubble, change } = await deps.apply(actions, epoch);
    if (change) {
      deps.dispatch({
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
    if (bubble) deps.dispatch({ type: 'local', epoch, message: bubble });
    // 바뀐 것이 없으면 새 렌더가 없어 커밋을 기다리면 대기 상한만큼 채팅이 잠긴다.
    if (change || bubble) await deps.waitForCommit();
  } finally {
    deps.dispatch({ type: 'settle', epoch });
  }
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
      current: {
        regionId: latest.selectedRegions[0] ?? null,
        hasBasketItems: latest.hasBasketItems,
        tripDate: latest.tripDate,
      },
      confirmRegionChange,
      isLive: isLiveAt(epoch),
      resolveContents: (ids) => resolveContents(ids, stateRef.current.messages),
      getSnapshot: () => appRef.current.damiSnapshot,
      getItemIdByContentId: () => appRef.current.itemIdByContentId,
    };
  };

  // send·retry 공통. 리듀서가 상태를 바꾸지 않으면(pending 등) 아무것도 보내지 않는다.
  const run = async (event: DamiChatEvent, text: string) => {
    const before = stateRef.current;
    if (dispatch(event) === before) return;
    const { epoch } = before;
    const isLive = isLiveAt(epoch);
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
      const { bubble, change } = await applyDamiReply(reply, makeApplyDeps(epoch));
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

  // 보낼 때 지금 앱 상태로 직전 활성 surface를 동결한다.
  const send = (text: string) =>
    run({ type: 'send', text, freeze: toSurfaceValues(appRef.current) }, text);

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

  // 날짜·동행 부품 조작. 그 답이 활성 surface이고 다른 일을 하는 중이 아닐 때만 적용한다.
  const applyParts = (reply: DamiReply, actions: DamiAction[]) =>
    applySurfaceActions(reply, actions, {
      getState: () => stateRef.current,
      dispatch,
      apply: (a, epoch) => applyDamiReply({ ...reply, actions: a }, makeApplyDeps(epoch)),
      waitForCommit,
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
    awaitingReply: state.awaitingReply,
    send,
    retry,
    undo,
    applyParts,
    showMissing,
    lastReply: state.lastReply,
  };
}
