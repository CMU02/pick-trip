import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BasketItem } from '../types/basket';
import type { Content } from '../types/content';
import type { DamiAction, DamiReply } from '../types/dami';
import type { DamiSurface, DamiSurfaceValues } from '../types/damiSurface';
import type { DamiSnapshot } from '../utils/damiChanges';
import {
  activeSurfaceReply,
  applyDamiReply,
  applySurfaceActions,
  createCommitWaiter,
  createDamiChatState,
  type DamiApplyDeps,
  type DamiApplyResult,
  type DamiChange,
  type DamiChatEvent,
  type DamiChatState,
  damiErrorBubble,
  lastRetryBubble,
  latestChange,
  missingSentence,
  reduceDamiChat,
  resolveContents,
  toSurfaceValues,
  undoDamiChange,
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
  rows: [{ label: '동행', before: '정하지 않음', after: '가족' }],
  before: snap(),
  after: snap({ companion: 'whole_family' }),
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

    expect(state.messages[1]).toEqual({ role: 'dami', reply: r, changes: [change()] });
    const undone = reduceDamiChat(state, {
      type: 'undo-state',
      epoch: 0,
      reply: r,
      undo: 'undone',
    });
    expect(undone.messages[1]).toEqual({
      role: 'dami',
      reply: r,
      changes: [change({ undo: 'undone' })],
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
    const { changes } = s.messages[1] as { changes: DamiChange[] };
    return changes[changes.length - 1]?.undo;
  };

  it('undo_restoresBefore', async () => {
    const r = reply();
    const h = harness(withChange(r), snap({ companion: 'whole_family' }));

    await undoDamiChange(r, h.deps);

    expect(h.restore).toHaveBeenCalledWith(change().before);
    expect(undoOf(h.state())).toBe('undone');
    expect(h.state().pending).toBe(false);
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
        { role: 'dami', reply: reply(), changes: [] },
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
      actions: [{ kind: 'explore' }],
    });
  });

  it('rateLimited_member_noLoginHint', () => {
    const bubble = damiErrorBubble(error('DAMI_RATE_LIMITED', '그만'), '질문', false);
    expect(bubble.text).toBe('그만');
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
  it('showMissing_buildsSentence', () => {
    expect(missingSentence(['TRIP_DATE', 'PLACES'])).toBe(
      '일정을 만들려면 언제, 며칠 갈지, 가 볼 곳 두 곳 이상만 알려 주세요.',
    );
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

    const { bubble } = await applyDamiReply(regionChange, d);

    expect(bubble?.text).toBe('바꾸지 않았어요. 지금 바구니를 그대로 둘게요.');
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
    expect(bubble).toEqual({
      role: 'dami-local',
      mood: 'neutral',
      text: '지금 지역과 다른 곳은 담지 않았어요.',
      actions: [],
    });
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
    expect(bubble?.text).toBe('지금 지역과 다른 곳은 담지 않았어요.');
  });

  it('addPlaces_allOtherRegion_skipsAdd', async () => {
    const d = deps({ resolveContents: vi.fn(async () => [content('b', 'yeongju')]) });

    const { bubble } = await applyDamiReply(
      reply({ actions: [act({ type: 'ADD_PLACES', contentIds: ['b'] })] }),
      d,
    );

    expect(d.addPlaces).not.toHaveBeenCalled();
    expect(bubble?.text).toBe('지금 지역과 다른 곳은 담지 않았어요.');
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
        actions: [],
      },
      change: null,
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
      actions: [],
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

    expect(await applyDamiReply(regionChange, d)).toEqual({ bubble: null, change: null });
    expect(d.setTripRegion).not.toHaveBeenCalled();
    expect(d.addPlaces).not.toHaveBeenCalled();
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

const changesOf = (state: DamiChatState, r: DamiReply) => {
  const message = state.messages.find((m) => m.role === 'dami' && m.reply === r);
  return message?.role === 'dami' ? message.changes : undefined;
};

describe('changes per reply', () => {
  it("change appends to the reply's changes", () => {
    const r = reply();
    const second = change({ after: snap({ companion: 'with_kids' }) });

    const state = reduceDamiChat(withChange(r), {
      type: 'change',
      epoch: 0,
      reply: r,
      change: second,
    });

    expect(changesOf(state, r)).toEqual([change(), second]);
  });

  it('undo-state updates only the last change', () => {
    const r = reply();
    const second = change({ after: snap({ companion: 'with_kids' }) });
    const state = reduceDamiChat(withChange(r), {
      type: 'change',
      epoch: 0,
      reply: r,
      change: second,
    });

    const next = reduceDamiChat(state, { type: 'undo-state', epoch: 0, reply: r, undo: 'changed' });

    expect(changesOf(next, r)).toEqual([change(), { ...second, undo: 'changed' }]);
  });

  it('latestChange skips replies without changes', () => {
    const first = reply();
    let state = withChange(first);
    state = reduceDamiChat(state, {
      type: 'local',
      epoch: 0,
      message: damiErrorBubble(null, '', false),
    });
    const second = reply();
    state = reduceDamiChat(state, { type: 'reply', epoch: 0, text: 'q', reply: second });

    expect(latestChange(state.messages)).toEqual({ role: 'dami', reply: first, change: change() });
  });

  it('undo targets only the last change of the latest reply', async () => {
    const r = reply();
    const second = change({
      before: snap({ companion: 'whole_family' }),
      after: snap({ companion: 'with_kids' }),
    });
    let s = reduceDamiChat(withChange(r), { type: 'change', epoch: 0, reply: r, change: second });
    expect(latestChange(s.messages)?.change).toBe(second);
    const restore = vi.fn(async () => {});

    await undoDamiChange(r, {
      getState: () => s,
      dispatch: (e) => {
        s = reduceDamiChat(s, e);
        return s;
      },
      getSnapshot: () => snap({ companion: 'with_kids' }),
      restore,
    });

    expect(restore).toHaveBeenCalledWith(second.before);
    expect(changesOf(s, r)?.map((c) => c.undo)).toEqual(['available', 'undone']);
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
        { role: 'dami', reply: r, changes: [], frozen: first },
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

  it("appends change to the surface's reply", async () => {
    const r = reply({ surface: surface() });
    const h = harness(withChange(r));

    await applySurfaceActions(r, [dateAction], h.deps);

    expect(h.apply).toHaveBeenCalledWith([dateAction], 0);
    const changes = changesOf(h.state(), r);
    expect(changes).toHaveLength(2);
    expect(changes?.[1]).toMatchObject({
      before: applied.change?.before,
      after: applied.change?.after,
      undo: 'available',
    });
    expect(changes?.[1].rows.length).toBeGreaterThan(0);
    expect(latestChange(h.state().messages)?.change).toBe(changes?.[1]);
    expect(h.state().pending).toBe(false);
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
      vi.fn(async () => ({ bubble, change: null })),
    );

    await applySurfaceActions(r, [dateAction], h.deps);

    const { messages } = h.state();
    expect(messages[messages.length - 1]).toBe(bubble);
    expect(changesOf(h.state(), r)).toEqual([]);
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

    await applySurfaceActions(r, [dateAction], h.deps);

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
    expect(changesOf(h.state(), r)).toEqual([]);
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
    expect(changesOf(h.state(), r)).toHaveLength(1);
    release();
    await running;
    expect(h.state().pending).toBe(false);
  });

  it('does not wait for commit when nothing changed', async () => {
    const r = reply({ surface: surface() });
    const waitForCommit = vi.fn(() => new Promise<void>(() => {}));
    const h = harness(
      answered(r),
      vi.fn(async () => ({ bubble: null, change: null })),
      waitForCommit,
    );

    await applySurfaceActions(r, [dateAction], h.deps);

    expect(waitForCommit).not.toHaveBeenCalled();
    expect(h.state().pending).toBe(false);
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
