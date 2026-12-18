import { describe, expect, it, vi } from 'vitest';
import type { BasketItem } from '../types/basket';
import type { Content } from '../types/content';
import type { DamiAction, DamiReply } from '../types/dami';
import type { DamiSnapshot } from '../utils/damiChanges';
import {
  applyDamiReply,
  createDamiChatState,
  type DamiApplyDeps,
  type DamiChange,
  type DamiChatEvent,
  type DamiChatState,
  damiErrorBubble,
  lastRetryBubble,
  latestChange,
  missingSentence,
  reduceDamiChat,
  resolveContents,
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
  const undoOf = (s: DamiChatState) => (s.messages[1] as { change?: DamiChange }).change?.undo;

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
        { role: 'dami', reply: reply() },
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
