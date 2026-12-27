import { Alert } from 'react-native';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BasketItem } from '../types/basket';
import type { Content } from '../types/content';
import type { DamiAction, DamiMapView, DamiReply } from '../types/dami';
import type { DamiSurface, DamiSurfaceValues } from '../types/damiSurface';
import { changeCardRows, type DamiSnapshot } from '../utils/damiChanges';
import type { DamiConditionState } from '../utils/damiConditions';
import { type Decided, NOTHING_DECIDED } from '../utils/tripDecided';
import {
  activeSurfaceReply,
  applyConditionActions,
  applyDamiReply,
  applySurfaceActions,
  confirmRegionChange,
  createCommitWaiter,
  createConditionHold,
  createDamiChatState,
  type DamiApplyDeps,
  type DamiApplyResult,
  type DamiChange,
  type DamiChatEvent,
  type DamiChatState,
  type DamiTurnDeps,
  damiErrorBubble,
  lastRetryBubble,
  latestChange,
  missingBubble,
  missingSentence,
  otherRegionBubble,
  reduceDamiChat,
  resolveContents,
  runDamiTurn,
  showPlanPreview,
  toSurfaceValues,
  undoDamiChange,
  withCurrentMissing,
} from './useDamiChat';

const { fetchContentSummaries } = vi.hoisted(() => ({ fetchContentSummaries: vi.fn() }));
// biome-ignore lint/style/useNamingConvention: react-native의 export 이름 그대로다
vi.mock('react-native', () => ({ Alert: { alert: vi.fn() } }));
vi.mock('../contexts/AppStateContext', () => ({ useAppState: vi.fn() }));
vi.mock('../services/apiClient', () => ({ apiClient: {} }));
vi.mock('../services/deviceId', () => ({ getDeviceId: async () => 'dev-1' }));
vi.mock('../services/contentService', () => ({ fetchContentSummaries }));

const content = (id: string, regionId = 'hadong'): Content =>
  ({ id, regionId, name: `장소${id}` }) as Content;

const reply = (over: Partial<DamiReply> = {}): DamiReply => ({
  text: '좋아요',
  mood: 'happy',
  places: [],
  actions: [],
  suggestions: [],
  missing: [],
  readyToPlan: false,
  conditions: null,
  step: null,
  companionNote: null,
  surface: null,
  ...over,
});

const act = (a: Partial<DamiAction> & Pick<DamiAction, 'type'>): DamiAction => ({
  region: null,
  startDate: null,
  nights: null,
  companion: null,
  styles: null,
  travelModes: null,
  contentIds: null,
  priority: null,
  stayMinutes: null,
  departTime: null,
  ...a,
});

const item = (id: string, over: Partial<BasketItem> = {}): BasketItem => ({
  itemId: id,
  contentId: id,
  title: `장소${id}`,
  thumbnailUrl: null,
  priority: 'good',
  desiredStayMinutes: null,
  ...over,
});

const snap = (over: Partial<DamiSnapshot> = {}): DamiSnapshot => ({
  selectedRegions: ['hadong'],
  tripDate: null,
  dayStartTimesByDay: {},
  companion: null,
  stylePrefs: [],
  travelModes: ['CAR'],
  startContentId: null,
  basketItems: [item('x')],
  ...over,
});

const ALL_DECIDED: Decided = { region: true, tripDate: true, companion: true, departTime: true };

const deps = (over: Partial<DamiApplyDeps> = {}): DamiApplyDeps => ({
  current: { regionId: 'hadong', hasBasketItems: true, tripDate: null },
  confirmRegionChange: vi.fn(async () => true),
  setTripRegion: vi.fn(async () => {}),
  handleChangeTripDate: vi.fn(),
  setCompanion: vi.fn(),
  setStylePrefs: vi.fn(),
  setTravelModes: vi.fn(),
  resolveContents: vi.fn(async (ids: string[]) => ids.map((id) => content(id))),
  addPlaces: vi.fn(async () => {}),
  removePlaces: vi.fn(async () => {}),
  isLive: () => true,
  getSnapshot: vi.fn(() => snap()),
  setDayStartTimesByDay: vi.fn(),
  updateItemPriority: vi.fn(async () => {}),
  updateItemStayMinutes: vi.fn(async () => {}),
  getItemIdByContentId: () => ({ x: 'x' }),
  getDecided: () => ALL_DECIDED,
  setDecided: vi.fn(),
  ...over,
});

describe('reduceDamiChat', () => {
  it('send_whilePending_ignored', () => {
    const sent = reduceDamiChat(createDamiChatState(), { type: 'send', text: '하동 가고 싶어' });
    expect(sent.pending).toBe(true);

    expect(reduceDamiChat(sent, { type: 'send', text: '두 번째' })).toBe(sent);
  });

  it('history_keepsLast20Turns', () => {
    let state = createDamiChatState();
    for (let i = 1; i <= 25; i++) {
      state = reduceDamiChat(state, { type: 'send', text: `질문${i}` });
      state = reduceDamiChat(state, {
        type: 'reply',
        epoch: 0,
        text: `질문${i}`,
        reply: reply({ text: `답${i}`, places: [{ content: content(`c${i}`), reason: '' }] }),
      });
      state = reduceDamiChat(state, { type: 'settle', epoch: 0 });
    }

    expect(state.turns).toHaveLength(20);
    expect(state.turns[0]).toEqual({
      user: '질문6',
      dami: '답6',
      places: [{ contentId: 'c6', title: '장소c6', region: 'HADONG' }],
    });
    expect(state.lastReply?.text).toBe('답25');
    expect(state.pending).toBe(false);
  });

  it('retry_replacesFailedBubble_withoutNewUserMessage', () => {
    let state = reduceDamiChat(createDamiChatState(), { type: 'send', text: '하동 추천' });
    const failed = damiErrorBubble(
      Object.assign(new Error('늦어요'), { code: 'DAMI_TIMEOUT' }),
      '하동 추천',
      false,
    );
    state = reduceDamiChat(state, { type: 'local', epoch: 0, message: failed });
    expect(reduceDamiChat(state, { type: 'retry', message: failed })).toBe(state); // 아직 pending
    state = reduceDamiChat(state, { type: 'settle', epoch: 0 });

    state = reduceDamiChat(state, { type: 'retry', message: failed });

    expect(state.pending).toBe(true);
    expect(state.messages).toEqual([{ role: 'user', text: '하동 추천' }]);
    expect(state.turns).toEqual([]);
  });

  it('retry_bubbleWithoutRetryAction_ignored', () => {
    const bubble = { role: 'dami-local' as const, mood: 'sad' as const, text: 'x', actions: [] };
    const state = reduceDamiChat(createDamiChatState(), {
      type: 'local',
      epoch: 0,
      message: bubble,
    });

    expect(reduceDamiChat(state, { type: 'retry', message: bubble })).toBe(state);
  });

  it('local_sameNoticeTwiceInARow_notDuplicated', () => {
    const notice = {
      role: 'dami-local' as const,
      mood: 'thinking' as const,
      text: 'n',
      actions: [],
    };
    const once = reduceDamiChat(createDamiChatState(), {
      type: 'local',
      epoch: 0,
      message: notice,
    });

    expect(reduceDamiChat(once, { type: 'local', epoch: 0, message: { ...notice } })).toBe(once);
  });

  it('reset_clearsConversationAndUnlocks', () => {
    const sent = reduceDamiChat(createDamiChatState(), { type: 'send', text: '하동' });

    const state = reduceDamiChat(sent, { type: 'reset', epoch: 1 });

    expect(state).toEqual({ ...createDamiChatState(), epoch: 1 });
  });

  it('staleEpochEvents_dropped', () => {
    const sent = reduceDamiChat(createDamiChatState(), { type: 'send', text: '하동' });
    const reset = reduceDamiChat(sent, { type: 'reset', epoch: 1 });
    const next = reduceDamiChat(reset, { type: 'send', text: '영주' });

    // 리셋 전에 보낸 '하동'의 답·실패·settle이 늦게 와도 새 대화를 바꾸지 않는다.
    expect(reduceDamiChat(next, { type: 'reply', epoch: 0, text: '하동', reply: reply() })).toBe(
      next,
    );
    expect(
      reduceDamiChat(next, {
        type: 'local',
        epoch: 0,
        message: damiErrorBubble(new Error('x'), '하동', false),
      }),
    ).toBe(next);
    expect(reduceDamiChat(next, { type: 'settle', epoch: 0 })).toBe(next);
    expect(reduceDamiChat(next, { type: 'settle', epoch: 1 }).pending).toBe(false);
  });
});

const change = (over: Partial<DamiChange> = {}): DamiChange => ({
  rows: [{ key: 'companion', label: '동행', before: null, after: '가족 전체', reason: null }],
  reasons: {},
  before: snap(),
  after: snap({ companion: 'whole_family' }),
  noteBefore: null,
  noteAfter: null,
  undo: 'available',
  ...over,
});

// 답을 받고 변경 카드가 붙은 대화. pending은 풀려 있다.
const withChange = (r: DamiReply, c: DamiChange = change()) => {
  let state = reduceDamiChat(createDamiChatState(), { type: 'send', text: 'q' });
  state = reduceDamiChat(state, { type: 'reply', epoch: 0, text: 'q', reply: r });
  state = reduceDamiChat(state, { type: 'change', epoch: 0, reply: r, change: c });
  return reduceDamiChat(state, { type: 'settle', epoch: 0 });
};

describe('change events', () => {
  it('reduce_change_attachesToReply', () => {
    const r = reply();
    const state = withChange(r);

    expect(state.messages[1]).toEqual({ role: 'dami', reply: r, change: change() });
    const undone = reduceDamiChat(state, {
      type: 'undo-state',
      epoch: 0,
      reply: r,
      undo: 'undone',
    });
    expect(undone.messages[1]).toEqual({
      role: 'dami',
      reply: r,
      change: change({ undo: 'undone' }),
    });
  });

  it('reduce_changeWithStaleEpoch_ignored', () => {
    const r = reply();
    let state = reduceDamiChat(createDamiChatState(), { type: 'send', text: 'q' });
    state = reduceDamiChat(state, { type: 'reply', epoch: 0, text: 'q', reply: r });

    expect(reduceDamiChat(state, { type: 'change', epoch: 1, reply: r, change: change() })).toBe(
      state,
    );
    expect(reduceDamiChat(state, { type: 'undo-state', epoch: 1, reply: r, undo: 'undone' })).toBe(
      state,
    );
  });

  it('latestChange_hiddenAfterUserMessage', () => {
    const r = reply();
    const state = withChange(r);

    expect(latestChange(state.messages)?.reply).toBe(r);
    const next = reduceDamiChat(state, { type: 'send', text: '또' });
    expect(latestChange(next.messages)).toBeUndefined();
  });

  it('send_whileUndoing_ignored', () => {
    const undoing = reduceDamiChat(withChange(reply()), { type: 'undo-start' });
    expect(undoing.pending).toBe(true);

    expect(reduceDamiChat(undoing, { type: 'send', text: '하동' })).toBe(undoing);
    expect(reduceDamiChat(undoing, { type: 'undo-start' })).toBe(undoing);
  });
});

describe('undoDamiChange', () => {
  const harness = (
    state: DamiChatState,
    current: DamiSnapshot,
    restore = vi.fn(async () => {}),
  ) => {
    let s = state;
    const dispatch = vi.fn((e: DamiChatEvent) => {
      s = reduceDamiChat(s, e);
      return s;
    });
    return {
      deps: { getState: () => s, dispatch, getSnapshot: () => current, restore },
      restore,
      dispatch,
      state: () => s,
    };
  };
  const undoOf = (s: DamiChatState) => {
    const message = s.messages[1];
    return message.role === 'dami' ? message.change?.undo : undefined;
  };

  it('undo_restoresBefore', async () => {
    const r = reply();
    const h = harness(withChange(r), snap({ companion: 'whole_family' }));

    await undoDamiChange(r, h.deps);

    expect(h.restore).toHaveBeenCalledWith(change().before);
    expect(undoOf(h.state())).toBe('undone');
    expect(h.state().pending).toBe(false);
  });

  it('undo_restoresDecided', async () => {
    const r = reply();
    const decided = { decidedBefore: NOTHING_DECIDED, decidedAfter: ALL_DECIDED };
    const h = harness(withChange(r, change(decided)), snap({ companion: 'whole_family' }));

    await undoDamiChange(r, h.deps);

    expect(h.restore).toHaveBeenCalledWith(change().before, NOTHING_DECIDED);
  });

  it('undo_whenStateChangedAfterCard_refuses', async () => {
    const r = reply();
    // 카드를 본 뒤 바구니 탭에서 손으로 바꿈
    const h = harness(withChange(r), snap({ companion: 'whole_family', basketItems: [] }));

    await undoDamiChange(r, h.deps);

    expect(h.restore).not.toHaveBeenCalled();
    expect(undoOf(h.state())).toBe('changed');
    expect(h.state().pending).toBe(false);
  });

  it('undo_restoreThrows_failed', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const r = reply();
    const h = harness(
      withChange(r),
      snap({ companion: 'whole_family' }),
      vi.fn(async () => {
        throw new Error('disk');
      }),
    );

    await undoDamiChange(r, h.deps);

    expect(undoOf(h.state())).toBe('failed');
    expect(h.state().pending).toBe(false);
  });

  it('undo_whilePending_ignored', async () => {
    const r = reply();
    // 답을 기다리는 중
    const waiting = reduceDamiChat(withChange(r), { type: 'send', text: '또' });
    const h1 = harness(waiting, snap({ companion: 'whole_family' }));
    await undoDamiChange(r, h1.deps);
    expect(h1.dispatch).not.toHaveBeenCalled();
    expect(h1.restore).not.toHaveBeenCalled();

    // 되돌리는 중에 또 누름
    let release!: () => void;
    const h2 = harness(
      withChange(r),
      snap({ companion: 'whole_family' }),
      vi.fn(() => new Promise<void>((res) => (release = res))),
    );
    const first = undoDamiChange(r, h2.deps);
    await undoDamiChange(r, h2.deps);
    expect(h2.restore).toHaveBeenCalledTimes(1);
    release();
    await first;
    expect(undoOf(h2.state())).toBe('undone');
  });

  it('undo_notAvailableOrNotLatest_ignored', async () => {
    const r = reply();
    const done = harness(
      withChange(r, change({ undo: 'undone' })),
      snap({ companion: 'whole_family' }),
    );
    await undoDamiChange(r, done.deps);
    expect(done.dispatch).not.toHaveBeenCalled();

    const other = harness(withChange(r), snap({ companion: 'whole_family' }));
    await undoDamiChange(reply(), other.deps);
    expect(other.dispatch).not.toHaveBeenCalled();
  });

  it('undo_afterReset_ignored', async () => {
    const r = reply();
    let h!: ReturnType<typeof harness>;
    h = harness(
      withChange(r),
      snap({ companion: 'whole_family' }),
      vi.fn(async () => {
        h.dispatch({ type: 'reset', epoch: 1 }); // 복원 중 로그아웃·새 일정
      }),
    );

    await undoDamiChange(r, h.deps);

    expect(h.state()).toEqual({ ...createDamiChatState(), epoch: 1 });
  });
});

describe('lastRetryBubble', () => {
  it('returnsOnlyMostRecentFailedBubble', () => {
    const older = damiErrorBubble(new Error('x'), '첫 질문', false);
    const newer = damiErrorBubble(new Error('y'), '둘째 질문', false);
    const noRetry = { role: 'dami-local' as const, mood: 'sad' as const, text: 'z', actions: [] };

    expect(
      lastRetryBubble([
        { role: 'user', text: '첫 질문' },
        older,
        { role: 'user', text: '둘째 질문' },
        newer,
        noRetry,
      ]),
    ).toBe(newer);
    expect(lastRetryBubble([noRetry])).toBeUndefined();
  });

  it('userMessageAfterFailure_disablesRetry', () => {
    const failed = damiErrorBubble(new Error('x'), '첫 질문', false);

    expect(
      lastRetryBubble([
        { role: 'user', text: '첫 질문' },
        failed,
        { role: 'user', text: '다른 질문' },
        { role: 'dami', reply: reply(), change: null },
      ]),
    ).toBeUndefined();
  });
});

describe('damiErrorBubble', () => {
  const error = (code: string, message: string) => Object.assign(new Error(message), { code });

  it('rateLimited_guest_addsLoginHint', () => {
    const bubble = damiErrorBubble(
      error('DAMI_RATE_LIMITED', '오늘은 여기까지 도와드릴 수 있어요.'),
      '질문',
      true,
    );
    expect(bubble).toEqual({
      role: 'dami-local',
      mood: 'sad',
      text: '오늘은 여기까지 도와드릴 수 있어요.\n로그인하면 더 대화할 수 있어요.',
      actions: [{ kind: 'login' }, { kind: 'explore' }],
    });
  });

  it('rateLimited_member_noLoginHint', () => {
    const bubble = damiErrorBubble(error('DAMI_RATE_LIMITED', '그만'), '질문', false);
    expect(bubble.text).toBe('그만');
    expect(bubble.actions).toEqual([{ kind: 'explore' }]);
  });

  it('timeoutOrProviderFailed_offersRetryAndExplore', () => {
    for (const code of ['DAMI_TIMEOUT', 'DAMI_PROVIDER_FAILED']) {
      expect(damiErrorBubble(error(code, '실패'), '질문', false)).toEqual({
        role: 'dami-local',
        mood: 'sad',
        text: '실패',
        actions: [{ kind: 'retry', text: '질문' }, { kind: 'explore' }],
      });
    }
  });

  it('network_offersRetryWithSameText', () => {
    const bubble = damiErrorBubble(error('NETWORK_ERROR', '인터넷'), '질문', false);
    expect(bubble.actions).toEqual([{ kind: 'retry', text: '질문' }]);
  });

  it('tokenRefreshFailed_offersRetryWithSameText', () => {
    const bubble = damiErrorBubble(error('TOKEN_REFRESH_FAILED', '일시적 오류'), '질문', false);
    expect(bubble.actions).toEqual([{ kind: 'retry', text: '질문' }]);
  });

  it('errorWithoutCode_hidesInternalMessage', () => {
    const bubble = damiErrorBubble(new TypeError('x is undefined'), '질문', false);
    expect(bubble.text).not.toContain('undefined');
  });
});

describe('missingSentence', () => {
  it('asks only for what is missing', () => {
    expect(missingSentence(['REGION', 'TRIP_DATE', 'PLACES'])).toBe(
      '일정을 만들려면 어디로 언제 떠나는지와, 가 볼 곳 두 곳 이상이 필요해요.',
    );
    expect(missingSentence(['TRIP_DATE', 'PLACES'])).toBe(
      '일정을 만들려면 언제 떠나는지와, 가 볼 곳 두 곳 이상이 필요해요.',
    );
    expect(missingSentence(['REGION', 'PLACES'])).toBe(
      '일정을 만들려면 어디로 떠나는지와, 가 볼 곳 두 곳 이상이 필요해요.',
    );
    expect(missingSentence(['REGION', 'TRIP_DATE'])).toBe(
      '어디로 언제 떠나는지만 알려 주시면 돼요.',
    );
    expect(missingSentence(['TRIP_DATE'])).toBe('언제 떠나는지만 알려 주시면 돼요.');
    expect(missingSentence(['PLACES'])).toBe('가 볼 곳을 두 곳 이상 담아 주시면 돼요.');
    expect(missingSentence(['REGION'])).toBe('어느 지역으로 갈지만 알려 주시면 돼요.');
  });
});

describe('missingBubble', () => {
  const place = (id: string, regionId?: string) => ({ content: content(id, regionId), reason: '' });

  it('offers the date and the recommended places', () => {
    const last = reply({ places: [place('a'), place('b')] });
    expect(missingBubble(['TRIP_DATE', 'PLACES'], last).actions).toEqual([
      { kind: 'pickDate' },
      { kind: 'addPlaces', contents: [content('a'), content('b')] },
    ]);
  });

  it('does not offer places from several regions, or without a recommendation', () => {
    const mixed = reply({ places: [place('a'), place('b', 'yeongju')] });
    expect(missingBubble(['PLACES'], mixed).actions).toEqual([]);
    expect(missingBubble(['PLACES'], null).actions).toEqual([]);
    expect(missingBubble(['REGION'], reply({ places: [place('a')] })).actions).toEqual([]);
  });
});

describe('withCurrentMissing', () => {
  const user = { role: 'user', text: '골라 줘' } as const;
  const four = reply({ places: ['a', 'b'].map((id) => ({ content: content(id), reason: '' })) });
  const answer = { role: 'dami', reply: four, change: null } as const;

  it('다 채웠으면 묻던 말풍선을 뺀다', () => {
    const messages = [user, answer, missingBubble(['PLACES'], four)];
    expect(withCurrentMissing(messages, [], four)).toEqual([user, answer]);
  });

  it('일부만 채웠으면 남은 것만 묻는다', () => {
    const messages = [user, answer, missingBubble(['TRIP_DATE', 'PLACES'], four)];
    expect(withCurrentMissing(messages, ['TRIP_DATE'], four).at(-1)).toEqual({
      role: 'dami-local',
      mood: 'thinking',
      text: '언제 떠나는지만 알려 주시면 돼요.',
      actions: [{ kind: 'pickDate' }],
    });
  });

  it('지난 질문의 말풍선과 다른 말풍선은 건드리지 않는다', () => {
    const past = [user, answer, missingBubble(['PLACES'], four), user, answer];
    expect(withCurrentMissing(past, [], four)).toBe(past);
    const failed = [user, damiErrorBubble({}, '골라 줘', false)];
    expect(withCurrentMissing(failed, [], null)).toBe(failed);
  });
});

describe('missing-filled', () => {
  it('다 채운 물음을 지워, 한 곳을 다시 빼도 묻지 않은 말풍선이 되살아나지 않는다', () => {
    const recommended = reply({
      places: ['a', 'b'].map((id) => ({ content: content(id), reason: '' })),
    });
    let s = reduceDamiChat(createDamiChatState(), { type: 'send', text: '골라 줘' });
    s = reduceDamiChat(s, { type: 'reply', epoch: 0, text: '골라 줘', reply: recommended });
    s = reduceDamiChat(s, { type: 'settle', epoch: 0 });
    const answered = s.messages;
    s = reduceDamiChat(s, {
      type: 'local',
      epoch: 0,
      message: missingBubble(['PLACES'], recommended),
    });
    s = reduceDamiChat(s, { type: 'missing-filled' });
    expect(s.messages).toEqual(answered);
    expect(withCurrentMissing(s.messages, ['PLACES'], recommended)).toBe(s.messages);
    expect(reduceDamiChat(s, { type: 'missing-filled' })).toBe(s);
  });
});

describe('showPlanPreview', () => {
  const run = (start = createDamiChatState()) => {
    let s = start;
    showPlanPreview(
      {},
      {
        getState: () => s,
        dispatch: (event) => {
          s = reduceDamiChat(s, event);
          return s;
        },
      },
    );
    return s;
  };

  it('대화를 비우지 않고 미리보기와 만들기 버튼을 답으로 붙인다', () => {
    const before = withChange(reply());
    const after = run(before);
    expect(after.messages.slice(0, before.messages.length)).toEqual(before.messages);
    expect(after.messages.at(-2)).toEqual({ role: 'user', text: '이대로 일정 만들어 줘' });
    const last = activeSurfaceReply(after.messages);
    expect(last?.surface?.parts.map((part) => part.kind)).toEqual(['PlanPreview', 'PrimaryButton']);
    expect(last?.step).toBe('PLAN');
    expect(after).toMatchObject({ pending: false, awaitingReply: false, epoch: before.epoch });
  });

  it('다른 일을 하는 중이면 아무것도 붙이지 않는다', () => {
    const busy = { ...createDamiChatState(), pending: true };
    expect(run(busy)).toBe(busy);
  });
});

describe('otherRegionBubble', () => {
  it('names the place and its region, and offers what to do next', () => {
    const one = { name: '부석사', regionId: 'yeongju' };
    expect(otherRegionBubble([one], 'hadong')).toEqual({
      role: 'dami-local',
      mood: 'sad',
      text: '부석사는 영주에 있어서 담지 않았어요. 바구니에는 한 지역만 담을 수 있어요.',
      actions: [
        { kind: 'say', label: '영주로 바꾸기', text: '영주로 바꿔 줘' },
        { kind: 'say', label: '하동에서 비슷한 곳', text: '하동에서 비슷한 곳 추천해 줘' },
      ],
    });
  });

  it('several regions: no single region to move to', () => {
    const bubble = otherRegionBubble(
      [
        { name: '부석사', regionId: 'yeongju' },
        { name: '회룡포', regionId: 'yecheon' },
      ],
      null,
    );
    expect(bubble.text).toContain('부석사 외 1곳은 다른 지역에 있어서');
    expect(bubble.actions).toEqual([]);
  });
});

describe('confirmRegionChange', () => {
  const alert = vi.mocked(Alert.alert);

  it('says how many places are emptied', async () => {
    const answer = confirmRegionChange({ from: '하동', to: '영주', count: 4 });
    const [title, body, buttons] = alert.mock.calls[0];
    expect(title).toBe('영주로 바꿀까요?');
    expect(body).toBe('바구니에 담은 하동 장소 4곳이 비워져요.');
    expect(buttons?.map((b) => b.text)).toEqual(['그대로 두기', '바꾸기']);
    buttons?.[1].onPress?.();
    expect(await answer).toBe(true);
  });

  it('names the place being added', async () => {
    const answer = confirmRegionChange({ from: null, to: '예천', count: 2, placeName: '회룡포' });
    const [title, body, buttons, options] = alert.mock.calls[0];
    expect(title).toBe('예천으로 바꾸고 담을까요?');
    expect(body).toBe('바구니는 한 지역만 담을 수 있어요. 회룡포를 담으면 장소 2곳이 비워져요.');
    expect(buttons?.[1].text).toBe('바꾸고 담기');
    options?.onDismiss?.();
    expect(await answer).toBe(false);
  });
});

describe('applyDamiReply', () => {
  const regionChange = reply({
    actions: [
      act({ type: 'SET_REGION', region: 'YEONGJU' }),
      act({ type: 'ADD_PLACES', contentIds: ['a'] }),
    ],
  });

  it('regionConfirmCancelled_appliesNothing', async () => {
    const d = deps({ confirmRegionChange: vi.fn(async () => false) });

    const { bubble, outcome } = await applyDamiReply(regionChange, d);

    expect(bubble?.text).toBe('그대로 둘게요. 하동 바구니 1곳도 남아 있어요.');
    expect(outcome).toBe('cancelled');
    expect(d.confirmRegionChange).toHaveBeenCalledWith({ from: '하동', to: '영주', count: 1 });
    expect(d.setTripRegion).not.toHaveBeenCalled();
    expect(d.addPlaces).not.toHaveBeenCalled();
  });

  it('regionConfirmed_appliesInOrder', async () => {
    const d = deps({
      resolveContents: vi.fn(async (ids: string[]) => ids.map((id) => content(id, 'yeongju'))),
    });

    expect((await applyDamiReply(regionChange, d)).bubble).toBeNull();
    expect(d.setTripRegion).toHaveBeenCalledWith('yeongju');
    expect(d.addPlaces).toHaveBeenCalledWith([content('a', 'yeongju')]);
  });

  it('addPlaces_otherRegionContents_droppedWithNotice', async () => {
    const d = deps({
      resolveContents: vi.fn(async () => [content('a'), content('b', 'yeongju')]),
    });

    const { bubble } = await applyDamiReply(
      reply({ actions: [act({ type: 'ADD_PLACES', contentIds: ['a', 'b'] })] }),
      d,
    );

    expect(d.addPlaces).toHaveBeenCalledWith([content('a')]);
    expect(bubble?.text).toBe(
      '장소b는 영주에 있어서 담지 않았어요. 바구니에는 한 지역만 담을 수 있어요.',
    );
  });

  it('addPlaces_regionChangedThisTurn_filtersByNewRegion', async () => {
    const d = deps({
      resolveContents: vi.fn(async () => [content('a'), content('b', 'yeongju')]),
    });

    const { bubble } = await applyDamiReply(
      reply({
        actions: [
          act({ type: 'SET_REGION', region: 'YEONGJU' }),
          act({ type: 'ADD_PLACES', contentIds: ['a', 'b'] }),
        ],
      }),
      d,
    );

    expect(d.addPlaces).toHaveBeenCalledWith([content('b', 'yeongju')]);
    expect(bubble?.text).toBe(
      '장소a는 하동에 있어서 담지 않았어요. 바구니에는 한 지역만 담을 수 있어요.',
    );
  });

  it('addPlaces_allOtherRegion_skipsAdd', async () => {
    const d = deps({ resolveContents: vi.fn(async () => [content('b', 'yeongju')]) });

    const { bubble } = await applyDamiReply(
      reply({ actions: [act({ type: 'ADD_PLACES', contentIds: ['b'] })] }),
      d,
    );

    expect(d.addPlaces).not.toHaveBeenCalled();
    expect(bubble?.text).toBe(
      '장소b는 영주에 있어서 담지 않았어요. 바구니에는 한 지역만 담을 수 있어요.',
    );
  });

  it('planFails_showsApplyFailedBubble', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    // 서버가 깨진 actions를 보내도 대화가 실패(다시 보내기)로 번지지 않고 적용 실패 말풍선만 뜬다.
    const broken = reply({ actions: null as unknown as DamiAction[] });

    await expect(applyDamiReply(broken, deps())).resolves.toEqual({
      bubble: {
        role: 'dami-local',
        mood: 'sad',
        text: '바꾸는 중에 문제가 생겼어요. 바구니에서 확인해 주세요.',
        actions: [{ kind: 'basket' }],
      },
      change: null,
      outcome: 'failed',
    });
  });

  it('stepFails_stopsRemaining', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const d = deps({
      current: { regionId: null, hasBasketItems: false, tripDate: null },
      setTripRegion: vi.fn(async () => {
        throw new Error('disk');
      }),
    });

    const { bubble, change } = await applyDamiReply(regionChange, d);

    expect(d.confirmRegionChange).not.toHaveBeenCalled();
    expect(change).toBeNull();
    expect(bubble).toEqual({
      role: 'dami-local',
      mood: 'sad',
      text: '바꾸는 중에 문제가 생겼어요. 바구니에서 확인해 주세요.',
      actions: [{ kind: 'basket' }],
    });
    expect(d.addPlaces).not.toHaveBeenCalled();
  });

  it('resetWhileResolvingContents_skipsAddPlaces', async () => {
    let live = true;
    const d = deps({
      current: { regionId: 'yeongju', hasBasketItems: false, tripDate: null },
      resolveContents: vi.fn(async (ids: string[]) => {
        live = false; // 상세를 받는 동안 로그아웃·새 일정으로 대화가 리셋됨
        return ids.map((id) => content(id));
      }),
      isLive: () => live,
    });

    await applyDamiReply(reply({ actions: [act({ type: 'ADD_PLACES', contentIds: ['a'] })] }), d);

    expect(d.resolveContents).toHaveBeenCalled();
    expect(d.addPlaces).not.toHaveBeenCalled();
  });

  it('resetBeforeApplying_appliesNothing', async () => {
    const d = deps({ isLive: () => false });

    expect(await applyDamiReply(regionChange, d)).toEqual({
      bubble: null,
      change: null,
      outcome: 'cancelled',
    });
    expect(d.setTripRegion).not.toHaveBeenCalled();
    expect(d.addPlaces).not.toHaveBeenCalled();
  });

  it('resetDuringLastStep_cancelled', async () => {
    let live = true;
    const d = deps({
      removePlaces: vi.fn(async () => {
        live = false; // 저장하는 동안 로그아웃·새 일정으로 대화가 리셋됨
      }),
      isLive: () => live,
    });

    expect(
      await applyDamiReply(
        reply({ actions: [act({ type: 'REMOVE_PLACE', contentIds: ['x'] })] }),
        d,
      ),
    ).toEqual({ bubble: null, change: null, outcome: 'cancelled' });
  });
});

describe('applyDamiReply landed actions', () => {
  const landedReasons = async (actions: DamiAction[], over: Partial<DamiApplyDeps> = {}) => {
    const { landed } = await applyDamiReply(reply({ actions }), deps(over));
    return landed?.actions.map((action) => action.reason);
  };
  const remove = act({ type: 'REMOVE_PLACE', contentIds: ['x'], reason: '동선이 멀어서' });

  it('drops places from another region, already added or not in the basket', async () => {
    const add = (id: string) => act({ type: 'ADD_PLACES', contentIds: [id], reason: '유명해서' });
    const resolveContents = vi.fn(async () => [content('b', 'yeongju')]);
    expect(await landedReasons([add('b'), remove], { resolveContents })).toEqual(['동선이 멀어서']);
    expect(await landedReasons([add('x'), remove])).toEqual(['동선이 멀어서']);
    expect(await landedReasons([add('a'), { ...remove, contentIds: ['z'] }])).toEqual(['유명해서']);
  });

  it('drops an action the plan refused or one that set the same value', async () => {
    const actions = [
      act({ type: 'SET_TRIP_DATE', startDate: '2026-12-20', nights: 2, reason: '하루 더요.' }),
      act({ type: 'SET_DEPART_TIME', departTime: '03:00', reason: '일찍요.' }),
      act({ type: 'SET_TRAVEL_MODES', travelModes: ['CAR'], reason: '차로요.' }),
    ];
    expect(await landedReasons(actions)).toEqual(['하루 더요.']);
  });

  it('keeps a companion cleared from the spoken one', async () => {
    expect(
      await landedReasons([act({ type: 'SET_COMPANION', reason: '상관없다셔서요.' })]),
    ).toEqual(['상관없다셔서요.']);
  });
});

describe('applyDamiReply changes', () => {
  const toYeongju = reply({ actions: [act({ type: 'SET_REGION', region: 'YEONGJU' })] });

  it('apply_tripDateThenDepartTime_keepsOnlyNewTime', async () => {
    const d = deps({
      getSnapshot: vi.fn(() => snap({ dayStartTimesByDay: { 1: '09:00', 2: '08:00' } })),
    });

    await applyDamiReply(
      reply({
        actions: [
          act({ type: 'SET_TRIP_DATE', startDate: '2026-12-20', nights: 2 }),
          act({ type: 'SET_DEPART_TIME', departTime: '10:00' }),
        ],
      }),
      d,
    );

    expect(d.setDayStartTimesByDay).toHaveBeenLastCalledWith({ 1: '10:00' });
  });

  it('apply_departTimeOnly_keepsOtherDays', async () => {
    let times: Record<number, string> = { 1: '09:00' };
    const d = deps({
      getSnapshot: vi.fn(() => snap({ dayStartTimesByDay: times })),
      // 턴 시작 뒤, 출발 시각 step 전에 컨텍스트 값이 바뀜. 턴 시작 때 읽은 값을 쓰면 안 된다.
      setCompanion: vi.fn(() => {
        times = { 2: '08:00' };
      }),
    });

    await applyDamiReply(
      reply({
        actions: [
          act({ type: 'SET_COMPANION', companion: 'WHOLE_FAMILY' }),
          act({ type: 'SET_DEPART_TIME', departTime: '10:00' }),
        ],
      }),
      d,
    );

    expect(d.setDayStartTimesByDay).toHaveBeenLastCalledWith({ 1: '10:00', 2: '08:00' });
  });

  it('apply_priorityAndStay_useItemIds', async () => {
    const d = deps({
      getSnapshot: vi.fn(() => snap({ basketItems: [item('a', { itemId: 'itemA' })] })),
      getItemIdByContentId: () => ({ a: 'itemA' }),
    });

    const { change } = await applyDamiReply(
      reply({
        actions: [
          act({ type: 'SET_PRIORITY', contentIds: ['a', 'z'], priority: 'MUST_VISIT' }),
          act({ type: 'SET_STAY_MINUTES', contentIds: ['a', 'z'], stayMinutes: 120 }),
        ],
      }),
      d,
    );

    expect(d.updateItemPriority).toHaveBeenCalledTimes(1);
    expect(d.updateItemPriority).toHaveBeenCalledWith('itemA', 'must');
    expect(d.updateItemStayMinutes).toHaveBeenCalledTimes(1);
    expect(d.updateItemStayMinutes).toHaveBeenCalledWith('itemA', 120);
    expect(change?.after.basketItems).toEqual([
      item('a', { itemId: 'itemA', priority: 'must', desiredStayMinutes: 120 }),
    ]);
  });

  it('apply_beforeSnapshotTakenAfterRegionConfirm', async () => {
    let current = snap({ companion: 'whole_family' });
    const d = deps({
      getSnapshot: vi.fn(() => current),
      confirmRegionChange: vi.fn(async () => {
        current = snap({ companion: 'with_kids' }); // 확인 알림 동안 바뀜
        return true;
      }),
      resolveContents: vi.fn(async (ids: string[]) => ids.map((id) => content(id, 'yeongju'))),
    });

    const { change } = await applyDamiReply(toYeongju, d);

    expect(change?.before.companion).toBe('with_kids');
  });

  it('apply_addPlacesFiltered_afterHasOnlyAdded', async () => {
    const d = deps({
      resolveContents: vi.fn(async () => [content('a'), content('b', 'yeongju')]),
    });

    const { change } = await applyDamiReply(
      reply({ actions: [act({ type: 'ADD_PLACES', contentIds: ['a', 'b'] })] }),
      d,
    );

    expect(change?.after.basketItems.map((i) => i.contentId)).toEqual(['x', 'a']);
  });

  it('apply_returnsChange_whenStateChanged', async () => {
    const d = deps();

    const { bubble, change } = await applyDamiReply(
      reply({ actions: [act({ type: 'SET_COMPANION', companion: 'WHOLE_FAMILY' })] }),
      d,
    );

    expect(bubble).toBeNull();
    expect(change).toEqual({ before: snap(), after: snap({ companion: 'whole_family' }) });
  });

  it('apply_noEffectiveChange_returnsNullChange', async () => {
    const d = deps({ getSnapshot: vi.fn(() => snap({ companion: 'whole_family' })) });

    const { change } = await applyDamiReply(
      reply({ actions: [act({ type: 'SET_COMPANION', companion: 'WHOLE_FAMILY' })] }),
      d,
    );

    expect(change).toBeNull();
  });

  it('apply_regionCancelled_noChange', async () => {
    const d = deps({ confirmRegionChange: vi.fn(async () => false) });

    expect((await applyDamiReply(toYeongju, d)).change).toBeNull();
  });

  it('apply_failure_noChange', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const d = deps({
      setCompanion: vi.fn(() => {
        throw new Error('x');
      }),
    });

    const { bubble, change } = await applyDamiReply(
      reply({
        actions: [
          act({ type: 'SET_TRIP_DATE', startDate: '2026-12-20', nights: 1 }),
          act({ type: 'SET_COMPANION', companion: 'WHOLE_FAMILY' }),
        ],
      }),
      d,
    );

    expect(bubble?.text).toBe('바꾸는 중에 문제가 생겼어요. 바구니에서 확인해 주세요.');
    expect(change).toBeNull();
  });
});

// 앱 상태처럼 적용에 쓰는 setter도 정한 것으로 표시한다.
const decidedDeps = (start: Decided, over: Partial<DamiApplyDeps> = {}) => {
  let decided = start;
  const mark = (changed: Partial<Decided>) => {
    decided = { ...decided, ...changed };
  };
  const setDecided = vi.fn((value: Decided) => {
    decided = value;
  });
  const applyDeps = deps({
    getDecided: () => decided,
    setDecided,
    setTripRegion: vi.fn(async () => mark({ region: true, departTime: false })),
    handleChangeTripDate: vi.fn(() => mark({ tripDate: true, departTime: false })),
    ...over,
  });
  return { applyDeps, setDecided, mark, decided: () => decided };
};

describe('applyDamiReply 정한 값', () => {
  const date = act({ type: 'SET_TRIP_DATE', startDate: '2026-12-20', nights: 1 });
  const toYeongju = act({ type: 'SET_REGION', region: 'YEONGJU' });
  const fail = vi.fn(async () => {
    throw new Error('disk');
  });

  it('끝까지 적용하면 받은 action으로 한 번 기록한다', async () => {
    const h = decidedDeps(NOTHING_DECIDED);
    const result = await applyDamiReply(reply({ actions: [toYeongju, date] }), h.applyDeps);
    expect(h.setDecided).toHaveBeenCalledTimes(1);
    expect(h.decided()).toEqual({ ...NOTHING_DECIDED, region: true, tripDate: true });
    expect(result.newlyDecided).toBe(true);
    expect(result.landed).toMatchObject({
      decidedBefore: NOTHING_DECIDED,
      decidedAfter: h.decided(),
    });
  });

  it('이미 정한 값을 바꾸면 새로 정한 것이 아니다', async () => {
    const h = decidedDeps(ALL_DECIDED);
    const { newlyDecided } = await applyDamiReply(reply({ actions: [date] }), h.applyDeps);
    expect(newlyDecided).toBe(false);
  });

  it('취소하거나 실패하면 적용 전과 같다', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const cancelled = decidedDeps(NOTHING_DECIDED, { confirmRegionChange: async () => false });
    await applyDamiReply(reply({ actions: [toYeongju] }), cancelled.applyDeps);
    expect(cancelled.decided()).toEqual(NOTHING_DECIDED);

    const failed = decidedDeps(NOTHING_DECIDED, { removePlaces: fail });
    const remove = act({ type: 'REMOVE_PLACE', contentIds: ['x'] });
    await applyDamiReply(reply({ actions: [date, remove] }), failed.applyDeps);
    expect(failed.applyDeps.handleChangeTripDate).toHaveBeenCalled();
    expect(failed.decided()).toEqual(NOTHING_DECIDED);
  });

  it('확인하는 동안 정한 값도 적용 전 값에 담는다', async () => {
    const h = decidedDeps(NOTHING_DECIDED, {
      confirmRegionChange: async () => {
        h.mark({ companion: true });
        return true;
      },
    });
    const { landed } = await applyDamiReply(reply({ actions: [toYeongju] }), h.applyDeps);
    expect(landed?.decidedBefore).toEqual({ ...NOTHING_DECIDED, companion: true });
  });

  it('적용하는 사이에 새 대화가 시작되면 새 대화의 정한 값을 건드리지 않는다', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    for (const rejects of [false, true]) {
      let live = true;
      const h = decidedDeps(ALL_DECIDED, {
        isLive: () => live,
        removePlaces: async () => {
          live = false;
          h.mark(NOTHING_DECIDED);
          if (rejects) throw new Error('disk');
        },
      });
      const remove = act({ type: 'REMOVE_PLACE', contentIds: ['x'] });
      await applyDamiReply(reply({ actions: [remove] }), h.applyDeps);
      expect(h.setDecided).not.toHaveBeenCalled();
      expect(h.decided()).toEqual(NOTHING_DECIDED);
    }
  });
});

describe('resolveContents', () => {
  it('usesCardsBeforeFetching_keepsOrder', async () => {
    fetchContentSummaries.mockResolvedValue([content('b')]);
    const state = reduceDamiChat(
      reduceDamiChat(createDamiChatState(), { type: 'send', text: 'q' }),
      {
        type: 'reply',
        epoch: 0,
        text: 'q',
        reply: reply({ places: [{ content: content('a'), reason: '' }] }),
      },
    );

    const contents = await resolveContents(['b', 'a'], state.messages);

    expect(fetchContentSummaries).toHaveBeenCalledWith(['b']);
    expect(contents.map((c) => c.id)).toEqual(['b', 'a']);
  });
});

const surface = (over: Partial<DamiSurface> = {}): DamiSurface => ({
  surfaceId: 's1',
  parts: [{ kind: 'DatePicker', id: 'c1' }],
  places: {},
  compareFacts: {},
  trip: { startDate: null, nights: null, companion: null, travelModes: [] },
  ...over,
});

const values = (over: Partial<DamiSurfaceValues> = {}): DamiSurfaceValues => ({
  tripDate: { startDate: '2027-05-01', nights: 1 },
  companion: 'with_kids',
  travelModes: ['CAR'],
  basket: [],
  ...over,
});

// 답을 받고 pending이 풀린 대화
const answered = (r: DamiReply) => {
  let state = reduceDamiChat(createDamiChatState(), { type: 'send', text: 'q' });
  state = reduceDamiChat(state, { type: 'reply', epoch: 0, text: 'q', reply: r });
  return reduceDamiChat(state, { type: 'settle', epoch: 0 });
};

const changeOf = (state: DamiChatState, r: DamiReply) => {
  const message = state.messages.find((m) => m.role === 'dami' && m.reply === r);
  return message?.role === 'dami' ? message.change : undefined;
};

describe('one card per reply', () => {
  const family = snap({ companion: 'whole_family' });
  const kids = snap({ companion: 'with_kids' });
  const add = (state: DamiChatState, r: DamiReply, c: DamiChange) =>
    reduceDamiChat(state, { type: 'change', epoch: 0, reply: r, change: c });

  it('a second change folds into the first card', () => {
    const r = reply();
    const state = add(withChange(r), r, change({ before: family, after: kids }));

    expect(changeOf(state, r)).toMatchObject({ before: snap(), after: kids });
    expect(changeOf(state, r)?.rows).toHaveLength(1);
  });

  it('coming back to the start removes the card', () => {
    const r = reply();
    const state = add(withChange(r), r, change({ before: family, after: snap() }));

    expect(changeOf(state, r)).toBeNull();
    expect(latestChange(state.messages)).toBeUndefined();
  });

  it('a hand edit in between replaces the card', () => {
    const r = reply();
    const edited = snap({ companion: 'whole_family', basketItems: [] });
    const next = change({ before: edited, after: snap({ basketItems: [] }) });

    expect(changeOf(add(withChange(r), r, next), r)).toBe(next);
  });

  it('undo-state only touches its own reply', () => {
    const r = reply();
    const state = withChange(r);

    expect(
      reduceDamiChat(state, { type: 'undo-state', epoch: 0, reply: reply(), undo: 'undone' }),
    ).toBe(state);
  });

  it('undo after two part changes goes back to the very first state', async () => {
    const r = reply();
    let s = add(
      withChange(r, change({ noteBefore: '친구들과' })),
      r,
      change({ before: family, after: kids }),
    );
    const restore = vi.fn(async () => {});

    await undoDamiChange(r, {
      getState: () => s,
      dispatch: (e) => {
        s = reduceDamiChat(s, e);
        return s;
      },
      getSnapshot: () => kids,
      restore,
    });

    expect(restore).toHaveBeenCalledWith(snap());
    expect(changeOf(s, r)?.undo).toBe('undone');
    // 동행을 고르며 지운 "친구들과"도 함께 돌아온다.
    expect(s.companionNote).toBe('친구들과');
  });

  it('undo is refused once the spoken companion changed', async () => {
    const r = reply();
    let s = reduceDamiChat(withChange(r), { type: 'note', epoch: 0, note: '친구들과' });
    const restore = vi.fn(async () => {});

    await undoDamiChange(r, {
      getState: () => s,
      dispatch: (e) => {
        s = reduceDamiChat(s, e);
        return s;
      },
      getSnapshot: () => family,
      restore,
    });

    expect(restore).not.toHaveBeenCalled();
    expect(changeOf(s, r)?.undo).toBe('changed');
    expect(s.companionNote).toBe('친구들과');
  });

  it('latestChange skips a local bubble', () => {
    const r = reply();
    const state = reduceDamiChat(withChange(r), {
      type: 'local',
      epoch: 0,
      message: damiErrorBubble(null, '', false),
    });

    expect(latestChange(state.messages)).toEqual({ role: 'dami', reply: r, change: change() });
  });
});

describe('companionNote', () => {
  it('reset and stale epochs', () => {
    const noted = reduceDamiChat(createDamiChatState(), {
      type: 'note',
      epoch: 0,
      note: '친구들과',
    });
    expect(noted.companionNote).toBe('친구들과');
    expect(reduceDamiChat(noted, { type: 'note', epoch: 0, note: '친구들과' })).toBe(noted);
    expect(reduceDamiChat(noted, { type: 'note', epoch: 9, note: null })).toBe(noted);
    expect(reduceDamiChat(noted, { type: 'reset', epoch: 1 }).companionNote).toBeNull();
  });
});

describe('send freezes the condition chips', () => {
  const conditions = (companionNote: string): DamiConditionState => ({
    regionName: '하동',
    tripDate: null,
    companion: null,
    companionNote,
    travelModes: [],
    stylePrefs: [],
  });
  const frozenOf = (state: DamiChatState, r: DamiReply) => {
    const message = state.messages.find((m) => m.role === 'dami' && m.reply === r);
    return message?.role === 'dami' ? message.frozenConditions : undefined;
  };

  it('freezes the last reply even without a surface, only once', () => {
    const r = reply();
    const first = reduceDamiChat(answered(r), {
      type: 'send',
      text: '또',
      freezeConditions: conditions('친구들과'),
    });
    expect(frozenOf(first, r)?.companionNote).toBe('친구들과');

    // 보내기가 실패한 뒤 새로 물어도 처음 얼린 값을 지킨다.
    const failed = reduceDamiChat(first, { type: 'settle', epoch: 0 });
    const second = reduceDamiChat(failed, {
      type: 'send',
      text: '다시',
      freezeConditions: conditions('동료와'),
    });
    expect(frozenOf(second, r)?.companionNote).toBe('친구들과');
  });
});

describe('runDamiTurn', () => {
  const mapView = { south: 35.1, west: 127.6, north: 35.3, east: 127.8 };
  const none: DamiApplyResult = { bubble: null, change: null, outcome: 'applied' };

  const harness = (over: Partial<DamiTurnDeps> = {}, start = createDamiChatState()) => {
    let s = start;
    const dispatch = vi.fn((e: DamiChatEvent) => {
      s = reduceDamiChat(s, e);
      return s;
    });
    const deps = {
      getState: () => s,
      dispatch,
      apply: vi.fn(async () => none),
      isLive: (epoch: number) => s.epoch === epoch,
      request: vi.fn(async () => reply()),
      hasCompanion: () => false,
      regionId: () => 'hadong',
      isGuest: () => false,
      ...over,
    } satisfies DamiTurnDeps;
    const send = (text: string, view: DamiMapView | null = null) =>
      runDamiTurn({ type: 'send', text }, text, view, deps);
    return { deps, dispatch, send, state: () => s };
  };

  it('sends the map view and the spoken companion', async () => {
    const start = { ...createDamiChatState(), companionNote: '친구들과' };
    const h = harness({}, start);

    await h.send('이 근처 맛집', mapView);

    expect(h.deps.request).toHaveBeenCalledWith({
      message: '이 근처 맛집',
      history: [],
      companionNote: '친구들과',
      mapView,
    });
    expect(h.state().pending).toBe(false);
  });

  it('remembers the trip region the answer came in', async () => {
    const h = harness();
    await h.send('추천해 줘');
    expect(h.state().messages.at(-1)).toMatchObject({ role: 'dami', regionId: 'hadong' });
  });

  it('retry uses the map view of the first try and adds no user bubble', async () => {
    const request = vi
      .fn<DamiTurnDeps['request']>()
      .mockRejectedValueOnce(Object.assign(new Error('늦어요'), { code: 'DAMI_TIMEOUT' }))
      .mockResolvedValueOnce(reply());
    const h = harness({ request });
    await h.send('이 근처 맛집', mapView);

    const failed = lastRetryBubble(h.state().messages);
    if (!failed) throw new Error('실패 말풍선이 없다');
    const action = failed.actions.find((a) => a.kind === 'retry');
    expect(action).toEqual({ kind: 'retry', text: '이 근처 맛집', mapView });

    await runDamiTurn(
      { type: 'retry', message: failed },
      action?.text ?? '',
      action?.mapView ?? null,
      h.deps,
    );

    expect(request.mock.calls[1][0]).toMatchObject({ message: '이 근처 맛집', mapView });
    expect(h.state().messages.map((m) => m.role)).toEqual(['user', 'dami']);
  });

  it('a chat without a map keeps no map view for retry', async () => {
    const h = harness({
      request: vi.fn(async () => {
        throw Object.assign(new Error('x'), { code: 'NETWORK_ERROR' });
      }),
    });
    await h.send('안녕');
    expect(lastRetryBubble(h.state().messages)?.actions).toEqual([{ kind: 'retry', text: '안녕' }]);
  });

  it('learns the spoken companion, and drops it once a companion is chosen in the app', async () => {
    const h = harness({ request: vi.fn(async () => reply({ companionNote: '친구들과' })) });
    await h.send('친구들이랑 가');
    expect(h.state().companionNote).toBe('친구들과');

    const chosen = harness(
      { hasCompanion: () => true, request: vi.fn(async () => reply({ companionNote: '동료와' })) },
      h.state(),
    );
    await chosen.send('또');
    expect(chosen.deps.request).toHaveBeenCalledWith(
      expect.objectContaining({ companionNote: null }),
    );
    expect(chosen.state().companionNote).toBeNull();
  });

  it('keeps the earlier spoken companion when a reply says nothing new', async () => {
    const h = harness({}, { ...createDamiChatState(), companionNote: '친구들과' });
    await h.send('주차 편한 곳');
    expect(h.state().companionNote).toBe('친구들과');
  });

  it('choosing a companion in talk clears the note, and undo brings both back', async () => {
    const before = snap({ tripDate: null });
    const after = snap({ companion: 'whole_family' });
    const actions = [act({ type: 'SET_COMPANION', companion: 'WHOLE_FAMILY' })];
    const r = reply({ actions });
    const h = harness(
      { request: vi.fn(async () => r) },
      { ...createDamiChatState(), companionNote: '친구들과' },
    );
    h.deps.apply = vi.fn(async () => {
      h.dispatch({ type: 'note', epoch: 0, note: null }); // 동행 step이 지운다
      return { bubble: null, change: { before, after }, outcome: 'applied' as const };
    });
    await h.send('가족이랑 갈래');

    expect(h.state().companionNote).toBeNull();
    expect(changeOf(h.state(), r)).toMatchObject({ noteBefore: '친구들과', noteAfter: null });

    const restore = vi.fn(async () => {});
    await undoDamiChange(r, { ...h.deps, getSnapshot: () => after, restore });
    expect(restore).toHaveBeenCalledWith(before);
    expect(h.state().companionNote).toBe('친구들과');
  });

  describe('a turn that only changes the spoken companion', () => {
    const landed = {
      snapshot: snap(),
      actions: [],
      decidedBefore: ALL_DECIDED,
      decidedAfter: ALL_DECIDED,
    };
    const heard = (note: string | null, start: string | null) =>
      harness(
        {
          request: vi.fn(async () => reply({ companionNote: note })),
          apply: vi.fn(async () => ({ ...none, landed })),
        },
        { ...createDamiChatState(), companionNote: start },
      );
    const lastChange = (state: DamiChatState) => {
      const message = state.messages.at(-1);
      if (message?.role !== 'dami' || !message.change) throw new Error('변경이 없다');
      return { reply: message.reply, change: message.change };
    };

    it('shows a card and can be undone', async () => {
      const h = heard('동료들과', '친구들과');
      await h.send('동료들이랑 갈래');

      const last = lastChange(h.state());
      expect(changeCardRows(last.change)).toMatchObject([
        { label: '동행', before: '친구들과', after: '동료들과' },
      ]);
      const restore = vi.fn(async () => {});
      await undoDamiChange(last.reply, { ...h.deps, getSnapshot: () => snap(), restore });
      expect(h.state().companionNote).toBe('친구들과');
      expect(lastChange(h.state()).change.undo).toBe('undone');
    });

    it('clearing it shows a card with the reason', async () => {
      const h = heard(null, '친구들과');
      const actions = [act({ type: 'SET_COMPANION', reason: '상관없다셔서요.' })];
      h.deps.apply = vi.fn(async () => {
        h.dispatch({ type: 'note', epoch: 0, note: null }); // 동행 step이 지운다
        return { ...none, landed: { ...landed, actions } };
      });
      await h.send('동행 상관없어');

      expect(changeCardRows(lastChange(h.state()).change)).toMatchObject([
        { before: '친구들과', after: '정하지 않음', reason: '상관없다셔서요.' },
      ]);
    });

    it('draws no card when heard for the first time or said again', async () => {
      const first = heard('친구들과', null);
      await first.send('친구들이랑 가');
      expect(changeCardRows(lastChange(first.state()).change)).toEqual([]);

      const again = heard('친구들과', '친구들과');
      await again.send('친구들이랑 간다니까');
      expect(again.state().messages.at(-1)).toMatchObject({ change: null });
    });
  });

  it('undecidedCompanion_keepsSpokenNote', async () => {
    // 내 정보의 동행은 '아이와 함께'지만 이 대화에서 정하지 않았다.
    const last = snap({ companion: 'with_kids' });
    const { applyDeps } = decidedDeps(NOTHING_DECIDED, { getSnapshot: () => last });
    const actions = [act({ type: 'SET_TRIP_DATE', startDate: '2026-12-20', nights: 1 })];
    const r = reply({ actions, companionNote: '친구들과' });
    const h = harness({
      request: vi.fn(async () => r),
      apply: vi.fn((toApply: DamiAction[]) => applyDamiReply({ actions: toApply }, applyDeps)),
    });
    await h.send('친구들과 12월 20일에 가');
    expect(h.state().companionNote).toBe('친구들과');
    const change = changeOf(h.state(), r);
    expect(change?.rows).toMatchObject([
      { key: 'tripDate', before: null },
      { key: 'companion', before: null, after: '친구들과' },
    ]);
    if (change) expect(changeCardRows(change)).toEqual([]);
  });

  it('a cancelled turn forgets the companion it heard', async () => {
    const h = harness({
      request: vi.fn(async () => reply({ companionNote: '친구들과' })),
      apply: vi.fn(async () => ({ ...none, outcome: 'cancelled' as const })),
    });
    await h.send('친구들이랑 영주 갈래');
    expect(h.state().companionNote).toBeNull();
  });

  it('server reasons reach the card', async () => {
    const actions = [
      act({ type: 'SET_COMPANION', companion: 'WHOLE_FAMILY', reason: '부모님도요.' }),
    ];
    const r = reply({ actions });
    const h = harness({
      request: vi.fn(async () => r),
      apply: vi.fn(async () => ({
        bubble: null,
        change: {
          before: snap({ companion: 'with_kids' }),
          after: snap({ companion: 'whole_family' }),
        },
        outcome: 'applied' as const,
        landed: {
          snapshot: snap({ companion: 'whole_family' }),
          actions,
          decidedBefore: ALL_DECIDED,
          decidedAfter: ALL_DECIDED,
        },
      })),
    });
    await h.send('부모님도 가셔');
    expect(changeOf(h.state(), r)?.rows[0]).toMatchObject({
      before: '아이와 함께',
      reason: '부모님도요.',
    });
  });

  it('a second send while waiting is not requested', async () => {
    let answer!: (r: DamiReply) => void;
    const request = vi.fn(() => new Promise<DamiReply>((res) => (answer = res)));
    const h = harness({ request });

    const first = h.send('첫 말');
    await h.send('둘째 말');
    expect(request).toHaveBeenCalledTimes(1);
    answer(reply());
    await first;
    expect(h.state().messages.map((m) => m.role)).toEqual(['user', 'dami']);
  });

  it('a reset while waiting drops the late reply without applying it', async () => {
    let answer!: (r: DamiReply) => void;
    const h = harness({ request: vi.fn(() => new Promise<DamiReply>((res) => (answer = res))) });

    const sent = h.send('첫 말');
    h.dispatch({ type: 'reset', epoch: 1 });
    answer(reply({ companionNote: '친구들과' }));
    await sent;

    expect(h.deps.apply).not.toHaveBeenCalled();
    expect(h.state()).toEqual({ ...createDamiChatState(), epoch: 1 });
  });

  it('a reset while applying leaves the new conversation empty', async () => {
    const h = harness({ request: vi.fn(async () => reply({ companionNote: '친구들과' })) });
    h.deps.apply = vi.fn(async () => {
      h.dispatch({ type: 'reset', epoch: 1 });
      return {
        ...none,
        change: { before: snap(), after: snap({ companion: 'with_kids' as const }) },
      };
    });

    await h.send('첫 말');

    expect(h.state()).toEqual({ ...createDamiChatState(), epoch: 1 });
  });
});

describe('applyConditionActions', () => {
  const harness = (result: Partial<DamiApplyResult> = {}, start = withChange(reply())) => {
    let s = start;
    const dispatch = vi.fn((e: DamiChatEvent) => {
      s = reduceDamiChat(s, e);
      return s;
    });
    const deps = {
      getState: () => s,
      dispatch,
      apply: vi.fn(
        async (): Promise<DamiApplyResult> => ({
          bubble: null,
          change: null,
          outcome: 'applied',
          ...result,
        }),
      ),
      waitForCommit: vi.fn(async () => {}),
      getSnapshot: () => snap(),
      restore: vi.fn(async () => {}),
    };
    return { deps, dispatch, state: () => s };
  };
  const kids = [act({ type: 'SET_COMPANION', companion: 'WITH_CHILD' })];

  it('changes the trip without a bubble or a card', async () => {
    const start = withChange(reply());
    const h = harness(
      { change: { before: snap(), after: snap({ companion: 'with_kids' }) } },
      start,
    );

    expect(await applyConditionActions(kids, h.deps)).toBe(true);

    expect(h.deps.apply).toHaveBeenCalledWith(kids, 0);
    expect(h.deps.waitForCommit).toHaveBeenCalledTimes(1);
    expect(h.state().messages).toEqual(start.messages);
    expect(h.state().pending).toBe(false);
  });

  it('does nothing while a reply is pending', async () => {
    const h = harness({}, reduceDamiChat(createDamiChatState(), { type: 'send', text: 'q' }));

    expect(await applyConditionActions(kids, h.deps)).toBe(false);

    expect(h.deps.apply).not.toHaveBeenCalled();
    expect(h.dispatch).not.toHaveBeenCalled();
  });

  it('a second tap and a send are blocked until it is done', async () => {
    let done!: () => void;
    const h = harness();
    h.deps.waitForCommit = vi.fn(async () => {});
    h.deps.apply = vi.fn(async () => {
      await new Promise<void>((res) => (done = res));
      return { bubble: null, change: null, outcome: 'applied' as const };
    });

    const first = applyConditionActions(kids, h.deps);
    expect(await applyConditionActions(kids, h.deps)).toBe(false);
    const locked = h.state();
    expect(reduceDamiChat(locked, { type: 'send', text: '또' })).toBe(locked);
    done();
    expect(await first).toBe(true);
    expect(h.deps.apply).toHaveBeenCalledTimes(1);
  });

  it('cancelled region change: silent, and tells the caller not to ask again', async () => {
    const start = withChange(reply());
    const bubble = damiErrorBubble(null, '', false);
    const h = harness({ outcome: 'cancelled', bubble }, start);

    expect(await applyConditionActions(kids, h.deps)).toBe(false);
    expect(h.state().messages).toEqual(start.messages);
  });

  it('failure says so', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const bubble = damiErrorBubble(null, '', false);
    const failed = harness({ outcome: 'failed', bubble });
    expect(await applyConditionActions(kids, failed.deps)).toBe(false);
    expect(failed.state().messages.at(-1)).toBe(bubble);

    const thrown = harness();
    thrown.deps.restore = vi.fn(async () => {
      throw new Error('disk');
    });
    expect(await applyConditionActions([act({ type: 'SET_TRIP_DATE' })], thrown.deps)).toBe(false);
    expect(thrown.state().messages.at(-1)).toMatchObject({
      text: '바꾸는 중에 문제가 생겼어요. 바구니에서 확인해 주세요.',
    });
    expect(thrown.state().pending).toBe(false);
  });

  it('removes the region or the date', async () => {
    const h = harness();
    expect(await applyConditionActions([act({ type: 'SET_REGION' })], h.deps)).toBe(true);
    expect(h.deps.restore).toHaveBeenCalledWith(snap({ selectedRegions: [] }));
  });

  it('a reset in between: the caller must not send', async () => {
    const h = harness();
    h.deps.apply = vi.fn(async () => {
      h.dispatch({ type: 'reset', epoch: 1 });
      return { bubble: null, change: null, outcome: 'applied' as const };
    });
    expect(await applyConditionActions(kids, h.deps)).toBe(false);
    expect(h.state()).toEqual({ ...createDamiChatState(), epoch: 1 });
  });
});

describe('createConditionHold', () => {
  const kids: DamiConditionState = {
    regionName: '하동',
    tripDate: null,
    companion: 'with_kids',
    companionNote: null,
    travelModes: ['CAR'],
    stylePrefs: [],
  };

  it('a send right after the change sees the values before it', async () => {
    const hold = createConditionHold();
    const seen = await hold.during(kids, async () => true).then(() => hold.held());
    expect(seen).toBe(kids);
  });

  it('a later send follows the current values', async () => {
    const hold = createConditionHold();
    await hold.during(kids, async () => true);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(hold.held()).toBeNull();
  });

  it('an earlier timer does not drop a newer hold', async () => {
    vi.useFakeTimers();
    try {
      const hold = createConditionHold();
      await hold.during(kids, async () => true);
      const family: DamiConditionState = { ...kids, companion: 'whole_family' };
      vi.setSystemTime(Date.now() + 1);
      await hold.during(family, async () => true);
      expect(vi.getTimerCount()).toBe(1);
      expect(hold.held()).toBe(family);
    } finally {
      vi.useRealTimers();
    }
  });

  it('holds nothing while changing, when cancelled or when it throws', async () => {
    const hold = createConditionHold();
    const cancelled = await hold.during(kids, async () => {
      expect(hold.held()).toBeNull();
      return false;
    });
    expect(cancelled).toBe(false);
    expect(hold.held()).toBeNull();
    await expect(hold.during(kids, () => Promise.reject(new Error('x')))).rejects.toThrow('x');
    expect(hold.held()).toBeNull();
  });
});

describe('awaitingReply', () => {
  it('send sets it until the reply arrives', () => {
    const sent = reduceDamiChat(createDamiChatState(), { type: 'send', text: 'q' });
    expect(sent.awaitingReply).toBe(true);

    const replied = reduceDamiChat(sent, { type: 'reply', epoch: 0, text: 'q', reply: reply() });
    expect(replied.awaitingReply).toBe(false);
    expect(replied.pending).toBe(true); // action 적용은 아직 이어진다
  });

  it('retry sets it, failure then settle clears it', () => {
    let state = reduceDamiChat(createDamiChatState(), { type: 'send', text: 'q' });
    const failed = damiErrorBubble({ code: 'NETWORK_ERROR' }, 'q', false);
    state = reduceDamiChat(state, { type: 'local', epoch: 0, message: failed });
    state = reduceDamiChat(state, { type: 'settle', epoch: 0 });
    expect(state.awaitingReply).toBe(false);

    state = reduceDamiChat(state, { type: 'retry', message: failed });
    expect(state.awaitingReply).toBe(true);
    state = reduceDamiChat(state, { type: 'local', epoch: 0, message: failed });
    expect(state.awaitingReply).toBe(true);
    state = reduceDamiChat(state, { type: 'settle', epoch: 0 });
    expect(state.awaitingReply).toBe(false);
  });

  it('undo-start and surface-start leave it false', () => {
    const idle = answered(reply());

    expect(reduceDamiChat(idle, { type: 'undo-start' }).awaitingReply).toBe(false);
    const started = reduceDamiChat(idle, { type: 'surface-start' });
    expect(started.pending).toBe(true);
    expect(started.awaitingReply).toBe(false);
    expect(reduceDamiChat(started, { type: 'surface-start' })).toBe(started);
  });

  it('reset clears it', () => {
    const sent = reduceDamiChat(createDamiChatState(), { type: 'send', text: 'q' });

    expect(reduceDamiChat(sent, { type: 'reset', epoch: 1 }).awaitingReply).toBe(false);
  });
});

describe('activeSurfaceReply', () => {
  it('returns the last dami reply with a surface', () => {
    const r = reply({ surface: surface() });

    expect(activeSurfaceReply(answered(r).messages)).toBe(r);
  });

  it('skips local bubbles after it', () => {
    const r = reply({ surface: surface() });
    const bubble = {
      role: 'dami-local' as const,
      mood: 'neutral' as const,
      text: 'n',
      actions: [],
    };
    const state = reduceDamiChat(answered(r), { type: 'local', epoch: 0, message: bubble });

    expect(activeSurfaceReply(state.messages)).toBe(r);
  });

  it('is undefined once the user spoke, even if sending failed', () => {
    const r = reply({ surface: surface() });
    let state = reduceDamiChat(answered(r), { type: 'send', text: '또' });
    state = reduceDamiChat(state, {
      type: 'local',
      epoch: 0,
      message: damiErrorBubble({ code: 'NETWORK_ERROR' }, '또', false),
    });
    state = reduceDamiChat(state, { type: 'settle', epoch: 0 });

    expect(activeSurfaceReply(state.messages)).toBeUndefined();
  });

  it('is undefined when the last reply has no surface', () => {
    let state = answered(reply({ surface: surface() }));
    state = reduceDamiChat(state, { type: 'send', text: '또' });
    state = reduceDamiChat(state, { type: 'reply', epoch: 0, text: '또', reply: reply() });

    expect(activeSurfaceReply(state.messages)).toBeUndefined();
  });
});

describe('send freezes the active surface', () => {
  const frozenOf = (state: DamiChatState, r: DamiReply) => {
    const message = state.messages.find((m) => m.role === 'dami' && m.reply === r);
    return message?.role === 'dami' ? message.frozen : undefined;
  };

  it('attaches the snapshot to the active reply', () => {
    const r = reply({ surface: surface() });

    const state = reduceDamiChat(answered(r), { type: 'send', text: '또', freeze: values() });

    expect(frozenOf(state, r)).toEqual(values());
    expect(state.messages[state.messages.length - 1]).toEqual({ role: 'user', text: '또' });
  });

  it('does not freeze when the send is refused', () => {
    const r = reply({ surface: surface() });
    const idle = answered(r);

    const blank = reduceDamiChat(idle, { type: 'send', text: '  ', freeze: values() });
    expect(blank).toBe(idle);
    const locked = reduceDamiChat(idle, { type: 'surface-start' });
    expect(reduceDamiChat(locked, { type: 'send', text: '또', freeze: values() })).toBe(locked);
    expect(frozenOf(locked, r)).toBeUndefined();
  });

  it('keeps an existing snapshot', () => {
    const r = reply({ surface: surface() });
    const first = values({ companion: 'with_parents' });
    const state: DamiChatState = {
      ...createDamiChatState(),
      messages: [
        { role: 'user', text: 'q' },
        { role: 'dami', reply: r, change: null, frozen: first },
      ],
    };

    const next = reduceDamiChat(state, { type: 'send', text: '또', freeze: values() });

    expect(frozenOf(next, r)).toBe(first);
  });
});

describe('history places', () => {
  it('history puts compared places first', () => {
    const places = Array.from({ length: 12 }, (_, i) => ({
      content: content(String(i + 1)),
      reason: '',
    }));
    const r = reply({
      places,
      surface: surface({
        parts: [
          {
            kind: 'PlaceCompare',
            id: 'c1',
            placeIds: ['20', '3'],
            recommendId: null,
            reason: null,
          },
        ],
        places: {
          '20': { content: content('20'), reason: '' },
          '3': { content: content('3'), reason: '' },
        },
      }),
    });

    const state = answered(r);
    const ids = state.turns[0].places.map((p) => p.contentId);

    expect(ids).toEqual(['20', '3', '1', '2', '4', '5', '6', '7', '8', '9', '10', '11']);
  });

  it('resolveContents knows surface places', async () => {
    fetchContentSummaries.mockClear();
    const state = answered(
      reply({ surface: surface({ places: { '5': { content: content('5'), reason: '' } } }) }),
    );

    const contents = await resolveContents(['5'], state.messages);

    expect(fetchContentSummaries).not.toHaveBeenCalled();
    expect(contents.map((c) => c.id)).toEqual(['5']);
  });
});

describe('applySurfaceActions', () => {
  const dateAction = act({ type: 'SET_TRIP_DATE', startDate: '2027-05-01', nights: 1 });
  const applied: DamiApplyResult = {
    bubble: null,
    change: { before: snap(), after: snap({ companion: 'with_kids' }) },
    outcome: 'applied',
  };

  const harness = (
    state: DamiChatState,
    apply: (actions: DamiAction[], epoch: number) => Promise<DamiApplyResult> = vi.fn(
      async () => applied,
    ),
    waitForCommit: () => Promise<void> = vi.fn(async () => {}),
  ) => {
    let s = state;
    const dispatch = vi.fn((e: DamiChatEvent) => {
      s = reduceDamiChat(s, e);
      return s;
    });
    return {
      deps: { getState: () => s, dispatch, apply, waitForCommit },
      apply,
      dispatch,
      state: () => s,
    };
  };

  it('ignores inactive reply', async () => {
    const r = reply({ surface: surface() });
    const later = reduceDamiChat(answered(r), { type: 'send', text: '또' });
    const h = harness(reduceDamiChat(later, { type: 'settle', epoch: 0 }));

    await applySurfaceActions(r, [dateAction], h.deps);

    expect(h.apply).not.toHaveBeenCalled();
    expect(h.dispatch).not.toHaveBeenCalled();
  });

  it('ignores while pending', async () => {
    const r = reply({ surface: surface() });
    const h = harness(reduceDamiChat(answered(r), { type: 'surface-start' }));

    await applySurfaceActions(r, [dateAction], h.deps);

    expect(h.apply).not.toHaveBeenCalled();
  });

  it("puts the change on the surface's reply", async () => {
    const r = reply({ surface: surface() });
    const h = harness(answered(r));

    expect(await applySurfaceActions(r, [dateAction], h.deps)).toBe(true);

    expect(h.apply).toHaveBeenCalledWith([dateAction], 0);
    expect(changeOf(h.state(), r)).toMatchObject({
      before: applied.change?.before,
      after: applied.change?.after,
      undo: 'available',
    });
    expect(changeOf(h.state(), r)?.rows.length).toBeGreaterThan(0);
    expect(h.state().pending).toBe(false);
  });

  it('picking again on the same reply keeps one card', async () => {
    const r = reply({ surface: surface() });
    const kids = snap({ companion: 'with_kids' });
    const parents = snap({ companion: 'with_parents' });
    const h = harness(
      answered(r),
      vi
        .fn()
        .mockResolvedValueOnce(applied)
        .mockResolvedValueOnce({ ...applied, change: { before: kids, after: parents } }),
    );

    await applySurfaceActions(r, [dateAction], h.deps);
    await applySurfaceActions(r, [dateAction], h.deps);

    expect(changeOf(h.state(), r)).toMatchObject({ before: snap(), after: parents });
    expect(changeOf(h.state(), r)?.rows).toHaveLength(1);
  });

  it('shows bubble from apply', async () => {
    const r = reply({ surface: surface() });
    const bubble = {
      role: 'dami-local' as const,
      mood: 'neutral' as const,
      text: 'b',
      actions: [],
    };
    const h = harness(
      answered(r),
      vi.fn(async () => ({ bubble, change: null, outcome: 'applied' as const })),
    );

    await applySurfaceActions(r, [dateAction], h.deps);

    const { messages } = h.state();
    expect(messages[messages.length - 1]).toBe(bubble);
    expect(changeOf(h.state(), r)).toBeNull();
    expect(h.state().pending).toBe(false);
  });

  it('settles when apply throws', async () => {
    const r = reply({ surface: surface() });
    const h = harness(
      answered(r),
      vi.fn(async () => {
        throw new Error('x');
      }),
    );

    await expect(applySurfaceActions(r, [dateAction], h.deps)).rejects.toThrow('x');

    expect(h.state().pending).toBe(false);
  });

  const staleBubble = {
    role: 'dami-local' as const,
    mood: 'neutral' as const,
    text: '리셋 전 안내',
    actions: [],
  };

  it('drops events after reset', async () => {
    const r = reply({ surface: surface() });
    let h!: ReturnType<typeof harness>;
    h = harness(
      answered(r),
      vi.fn(async () => {
        h.dispatch({ type: 'reset', epoch: 1 }); // 적용 중 로그아웃·새 일정
        return { ...applied, bubble: staleBubble };
      }),
    );

    // true면 화면이 비운 대화에 고른 말을 보낸다.
    expect(await applySurfaceActions(r, [dateAction], h.deps)).toBe(false);

    expect(h.state().messages).toEqual([]);
    expect(h.state()).toEqual({ ...createDamiChatState(), epoch: 1 });
  });

  it('drops events after reset even when the same reply comes back', async () => {
    const r = reply({ surface: surface() });
    let h!: ReturnType<typeof harness>;
    h = harness(
      answered(r),
      vi.fn(async () => {
        h.dispatch({ type: 'reset', epoch: 1 });
        // 리셋 뒤 새 대화에 같은 답 객체가 다시 붙어도 리셋 전 조작 결과는 붙지 않아야 한다.
        h.dispatch({ type: 'send', text: 'q' });
        h.dispatch({ type: 'reply', epoch: 1, text: 'q', reply: r });
        return { ...applied, bubble: staleBubble };
      }),
    );

    await applySurfaceActions(r, [dateAction], h.deps);

    const { messages } = h.state();
    expect(changeOf(h.state(), r)).toBeNull();
    expect(messages.some((m) => m.role === 'dami-local')).toBe(false);
    expect(messages.map((m) => m.role)).toEqual(['user', 'dami']);
  });

  it('waits for commit before releasing the lock', async () => {
    const r = reply({ surface: surface() });
    let release!: () => void;
    const waitForCommit = vi.fn(() => new Promise<void>((res) => (release = res)));
    const h = harness(answered(r), undefined, waitForCommit);

    const running = applySurfaceActions(r, [dateAction], h.deps);
    await vi.waitFor(() => expect(waitForCommit).toHaveBeenCalled());

    expect(h.state().pending).toBe(true);
    expect(changeOf(h.state(), r)).not.toBeNull();
    release();
    await running;
    expect(h.state().pending).toBe(false);
  });

  it('does not wait for commit when nothing changed', async () => {
    const r = reply({ surface: surface() });
    const waitForCommit = vi.fn(() => new Promise<void>(() => {}));
    const h = harness(
      answered(r),
      vi.fn(async () => ({ bubble: null, change: null, outcome: 'applied' as const })),
      waitForCommit,
    );

    expect(await applySurfaceActions(r, [dateAction], h.deps)).toBe(false);

    expect(waitForCommit).not.toHaveBeenCalled();
    expect(h.state().pending).toBe(false);
  });
});

describe('지난 여행과 같은 값 고르기', () => {
  const harness = (r: DamiReply, start: Decided) => {
    let s = answered(r);
    const last = snap({
      tripDate: { startDate: new Date(2027, 4, 1), durationType: '1night', nights: 1 },
    });
    const h = decidedDeps(start, {
      current: { regionId: 'hadong', hasBasketItems: true, tripDate: last.tripDate },
      getSnapshot: () => last,
    });
    const waitForCommit = vi.fn(async () => {});
    const surfaceDeps = {
      getState: () => s,
      dispatch: (e: DamiChatEvent) => {
        s = reduceDamiChat(s, e);
        return s;
      },
      apply: (actions: DamiAction[]) => applyDamiReply({ actions }, h.applyDeps),
      waitForCommit,
      getSnapshot: () => last,
      restore: vi.fn(async () => {}),
    };
    return { ...h, surfaceDeps, waitForCommit, state: () => s };
  };
  const date = act({ type: 'SET_TRIP_DATE', startDate: '2027-05-01', nights: 1 });

  it('sameAsLastTrip_countsAsDecided', async () => {
    const r = reply({ surface: surface() });
    const h = harness(r, NOTHING_DECIDED);

    expect(await applySurfaceActions(r, [date], h.surfaceDeps)).toBe(true);

    expect(h.setDecided).toHaveBeenCalledWith({ ...NOTHING_DECIDED, tripDate: true });
    expect(h.waitForCommit).toHaveBeenCalledTimes(1);
    const change = changeOf(h.state(), r);
    expect(change ? changeCardRows(change) : []).toEqual([]);
  });

  it('이미 정한 날짜를 다시 고르면 아무 일도 없다', async () => {
    const r = reply({ surface: surface() });
    const h = harness(r, ALL_DECIDED);
    expect(await applySurfaceActions(r, [date], h.surfaceDeps)).toBe(false);
    expect(h.waitForCommit).not.toHaveBeenCalled();
    expect(changeOf(h.state(), r)).toBeNull();
  });

  it('조건 칩에서 골라도 정한 값이 화면에 보인 뒤에 이어 간다', async () => {
    const h = harness(reply(), NOTHING_DECIDED);
    expect(await applyConditionActions([date], h.surfaceDeps)).toBe(true);
    expect(h.decided().tripDate).toBe(true);
    expect(h.waitForCommit).toHaveBeenCalledTimes(1);
  });
});

describe('createCommitWaiter', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  const settled = (p: Promise<void>) => {
    let done = false;
    p.then(() => {
      done = true;
    });
    return () => done;
  };

  it('resolves on commit and clears the timer', async () => {
    vi.useFakeTimers();
    const waiter = createCommitWaiter(300);
    const isDone = settled(waiter.wait());
    expect(vi.getTimerCount()).toBe(1);

    waiter.notifyCommit();
    await Promise.resolve();

    expect(isDone()).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    expect(waiter.pendingCount()).toBe(0);
  });

  it('resolves on timeout and forgets the waiter', async () => {
    vi.useFakeTimers();
    const waiter = createCommitWaiter(300);
    const isDone = settled(waiter.wait());

    await vi.advanceTimersByTimeAsync(299);
    expect(isDone()).toBe(false);
    await vi.advanceTimersByTimeAsync(1);

    expect(isDone()).toBe(true);
    expect(waiter.pendingCount()).toBe(0);
  });

  it('dispose clears timers and resolves waiters', async () => {
    vi.useFakeTimers();
    const waiter = createCommitWaiter(300);
    const first = settled(waiter.wait());
    const second = settled(waiter.wait());
    expect(vi.getTimerCount()).toBe(2);

    waiter.dispose();
    await Promise.resolve();

    expect(vi.getTimerCount()).toBe(0);
    expect(first()).toBe(true);
    expect(second()).toBe(true);
    expect(waiter.pendingCount()).toBe(0);
  });
});

describe('toSurfaceValues', () => {
  it('converts app state', () => {
    const result = toSurfaceValues({
      tripDate: { startDate: new Date(2027, 4, 1), nights: 1, durationType: '1night' },
      companion: 'with_kids',
      travelModes: ['CAR'],
      basketItems: [item('a', { title: null, thumbnailUrl: 'https://img/a.jpg' })],
    });

    expect(result).toEqual({
      tripDate: { startDate: '2027-05-01', nights: 1 },
      companion: 'with_kids',
      travelModes: ['CAR'],
      basket: [
        { contentId: 'a', title: '', thumbnailUrl: 'https://img/a.jpg', desiredStayMinutes: null },
      ],
    });
  });

  it('fills missing values with null', () => {
    const result = toSurfaceValues({
      tripDate: null,
      companion: null,
      travelModes: [],
      basketItems: [
        {
          ...item('a'),
          desiredStayMinutes: undefined as unknown as null,
          thumbnailUrl: undefined as unknown as null,
        },
      ],
    });

    expect(result.tripDate).toBeNull();
    expect(result.basket[0]).toEqual({
      contentId: 'a',
      title: '장소a',
      thumbnailUrl: null,
      desiredStayMinutes: null,
    });
  });
});

describe('저장한 대화 열기', () => {
  const talk = {
    messages: [{ role: 'user' as const, text: '하나' }],
    turns: [],
    companionNote: '친구들과',
    lastReply: null,
  };

  it('새 세대로 그 대화를 보여 주고, 앞 대화에서 늦게 온 답은 버린다', () => {
    const waiting = reduceDamiChat(createDamiChatState(), { type: 'send', text: '앞 대화' });
    const opened = reduceDamiChat(waiting, { type: 'open', epoch: 1, talk });
    expect(opened).toMatchObject({ ...talk, epoch: 1, pending: false, goneIds: [] });
    const late = reduceDamiChat(opened, { type: 'reply', epoch: 0, text: '앞', reply: reply() });
    expect(late).toBe(opened);
  });

  it('더 새 세대가 시작됐으면 열지 않는다', () => {
    const reset = reduceDamiChat(createDamiChatState(), { type: 'reset', epoch: 3 });
    expect(reduceDamiChat(reset, { type: 'open', epoch: 2, talk })).toBe(reset);
  });

  it('지금은 없는 장소는 그 대화에만 남는다', () => {
    const opened = reduceDamiChat(createDamiChatState(), { type: 'open', epoch: 1, talk });
    const marked = reduceDamiChat(opened, { type: 'gone', epoch: 1, ids: ['1'] });
    expect(marked.goneIds).toEqual(['1']);
    expect(reduceDamiChat(marked, { type: 'gone', epoch: 0, ids: ['2'] })).toBe(marked);
    expect(reduceDamiChat(marked, { type: 'reset', epoch: 2 }).goneIds).toEqual([]);
  });
});
