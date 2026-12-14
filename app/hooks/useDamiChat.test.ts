import { describe, expect, it, vi } from 'vitest';
import type { Content } from '../types/content';
import type { DamiAction, DamiReply } from '../types/dami';
import {
  applyDamiReply,
  createDamiChatState,
  type DamiApplyDeps,
  damiErrorBubble,
  lastRetryBubble,
  missingSentence,
  reduceDamiChat,
  resolveContents,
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

    const bubble = await applyDamiReply(regionChange, d);

    expect(bubble?.text).toBe('바꾸지 않았어요. 지금 바구니를 그대로 둘게요.');
    expect(d.setTripRegion).not.toHaveBeenCalled();
    expect(d.addPlaces).not.toHaveBeenCalled();
  });

  it('regionConfirmed_appliesInOrder', async () => {
    const d = deps({
      resolveContents: vi.fn(async (ids: string[]) => ids.map((id) => content(id, 'yeongju'))),
    });

    expect(await applyDamiReply(regionChange, d)).toBeNull();
    expect(d.setTripRegion).toHaveBeenCalledWith('yeongju');
    expect(d.addPlaces).toHaveBeenCalledWith([content('a', 'yeongju')]);
  });

  it('addPlaces_otherRegionContents_droppedWithNotice', async () => {
    const d = deps({
      resolveContents: vi.fn(async () => [content('a'), content('b', 'yeongju')]),
    });

    const bubble = await applyDamiReply(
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

    const bubble = await applyDamiReply(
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

    const bubble = await applyDamiReply(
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
      role: 'dami-local',
      mood: 'sad',
      text: '바꾸는 중에 문제가 생겼어요. 바구니에서 확인해 주세요.',
      actions: [],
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

    const bubble = await applyDamiReply(regionChange, d);

    expect(d.confirmRegionChange).not.toHaveBeenCalled();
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

    expect(await applyDamiReply(regionChange, d)).toBeNull();
    expect(d.setTripRegion).not.toHaveBeenCalled();
    expect(d.addPlaces).not.toHaveBeenCalled();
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
