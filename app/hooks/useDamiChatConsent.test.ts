import { beforeEach, describe, expect, it, vi } from 'vitest';
import { aiConsent } from '../services/aiConsent';
import { sendDamiMessage } from '../services/damiService';
import { sendReport } from '../services/reportService';
import { reportSheet } from '../services/reportSheet';
import type { Content } from '../types/content';
import type { DamiReply } from '../types/dami';
import { NOTHING_DECIDED } from '../utils/tripDecided';
import {
  createDamiChatState,
  type DamiLocalMessage,
  reduceDamiChat,
  useDamiChat,
} from './useDamiChat';
import { useDamiPlaceActions } from './useDamiPlaceActions';

// 담이에게 가는 모든 길이 동의 창을 거치는지 본다. 렌더 없이 훅을 부르고, 다시 부르면 다음 렌더를 흉내 낸다.
const { slots } = vi.hoisted(() => ({
  slots: { values: [] as { current: unknown }[], next: 0 },
}));
vi.mock('react', async (original) => {
  const slot = (initial: () => unknown) => {
    const index = slots.next++;
    slots.values[index] ??= { current: initial() };
    return slots.values[index];
  };
  return {
    ...(await original<typeof import('react')>()),
    useRef: (value: unknown) => slot(() => value),
    useState: (value: unknown) => {
      const held = slot(() => (typeof value === 'function' ? value() : value));
      return [
        held.current,
        (next: unknown) => {
          held.current = next;
        },
      ];
    },
    useEffect: (effect: () => void) => {
      effect();
    },
  };
});
const { storage, app } = vi.hoisted(() => ({
  storage: new Map<string, string>(),
  app: {} as Record<string, unknown>,
}));
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (key: string) => storage.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      storage.set(key, value);
    },
    removeItem: async (key: string) => {
      storage.delete(key);
    },
  },
}));
// biome-ignore lint/style/useNamingConvention: react-native의 export 이름 그대로다
vi.mock('react-native', () => ({ Alert: { alert: vi.fn() } }));
vi.mock('../contexts/AppStateContext', () => ({ useAppState: () => app }));
vi.mock('../services/apiClient', () => ({ apiClient: {} }));
vi.mock('../services/reportService', () => ({ sendReport: vi.fn() }));
vi.mock('../services/contentService', () => ({ fetchContentSummaries: vi.fn() }));
vi.mock('../services/damiService', () => ({
  buildDamiTrip: () => ({}),
  sendDamiMessage: vi.fn(),
}));

const settle = () => new Promise((resolve) => setTimeout(resolve, 5));
const place = (id: string) => ({ id, regionId: 'hadong', name: `장소${id}` }) as Content;

const reply = (over: Partial<DamiReply> = {}): DamiReply => ({
  text: '언제 떠나세요?',
  mood: 'happy',
  places: [],
  actions: [],
  suggestions: [],
  missing: [],
  readyToPlan: false,
  conditions: [],
  step: null,
  companionNote: null,
  surface: {
    surfaceId: 's1',
    parts: [],
    places: {},
    compareFacts: {},
    trip: { startDate: null, nights: null, companion: null, travelModes: [] },
  },
  ...over,
});

let epoch = 0;
const snapshot = () => ({
  selectedRegions: app.selectedRegions,
  tripDate: app.tripDate,
  companion: app.companion,
  stylePrefs: [],
  travelModes: [],
  basketItems: app.basketItems,
  dayStartTimesByDay: {},
  startContentId: null,
});

function setup() {
  slots.values = [];
  epoch = 0;
  Object.assign(app, {
    selectedIds: [] as string[],
    selectedRegions: ['hadong'],
    hasBasketItems: false,
    tripDate: null,
    companion: null,
    stylePrefs: [],
    travelModes: [],
    basketItems: [],
    decided: NOTHING_DECIDED,
    damiEpoch: 0,
    isGuest: true,
    itemIdByContentId: {},
    dayStartTimesByDay: {},
    getDamiEpoch: () => epoch,
    getDecided: () => NOTHING_DECIDED,
    setDecided: vi.fn(),
    setCompanion: vi.fn(),
    handleChangeTripDate: vi.fn(),
    setTripRegion: vi.fn(),
    addPlaces: vi.fn(async (contents: Content[]) => {
      app.selectedIds = contents.map(({ id }) => id);
    }),
    restoreDamiSnapshot: vi.fn(),
  });
  Object.defineProperty(app, 'damiSnapshot', { get: snapshot, configurable: true });
  const render = () => {
    slots.next = 0;
    const chat = useDamiChat();
    return { chat, actions: useDamiPlaceActions(chat, vi.fn()) };
  };
  return { render };
}

const sent = vi.mocked(sendDamiMessage);
const companionAction = { type: 'SET_COMPANION', companion: 'WITH_CHILD' } as never;

beforeEach(async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  await aiConsent.clear();
  sent.mockReset().mockResolvedValue(reply());
});

// 동의한 상태로 첫 답까지 받고, 동의를 거둔 대화를 만든다.
async function withReply(failing = false) {
  const view = setup();
  aiConsent.request('chat');
  await settle();
  aiConsent.answer(true);
  if (failing) sent.mockRejectedValueOnce(new Error('network'));
  await view.render().chat.send('하동 가고 싶어요');
  await settle();
  await aiConsent.clear();
  sent.mockClear();
  return view;
}

type View = ReturnType<typeof setup>;
const paths: [string, () => Promise<View>, (view: View) => unknown][] = [
  ['말하기', async () => setup(), (view) => view.render().chat.send('안녕')],
  [
    '다시 보내기',
    () => withReply(true),
    (view) => {
      const { chat } = view.render();
      return chat.retry(chat.messages.at(-1) as DamiLocalMessage);
    },
  ],
  [
    '부품 고르기',
    () => withReply(),
    async (view) => {
      const { chat } = view.render();
      if (await chat.applyParts(chat.lastReply as DamiReply, [companionAction])) {
        await chat.send('아이와 함께');
      }
    },
  ],
  [
    '조건 고치기',
    () => withReply(),
    async (view) => {
      const { chat } = view.render();
      if (await chat.applyConditions([companionAction])) await chat.send('조건을 바꿨어');
    },
  ],
  [
    '모두 담고 정하기',
    async () => setup(),
    (view) => view.render().actions.decide([place('c'), place('d')]),
  ],
  ['이곳으로 바꾸기', async () => setup(), (view) => view.render().actions.swap(place('c'))],
];

describe.each(paths)('동의 전 %s', (_name, prepare, act) => {
  it('동의 전에는 보내지 않고, 동의하면 한 번만 이어서 보낸다', async () => {
    const view = await prepare();
    act(view);
    act(view);
    await settle();
    expect(aiConsent.getState().asking).toBe('chat');
    expect(sent).not.toHaveBeenCalled();
    expect(app.addPlaces).not.toHaveBeenCalled();
    expect(app.setCompanion).not.toHaveBeenCalled();
    // 적용·담기가 앱 상태에 보이려면 다음 렌더가 있어야 한다.
    const rendering = setInterval(() => view.render(), 2);
    aiConsent.answer(true);
    await new Promise((resolve) => setTimeout(resolve, 60));
    clearInterval(rendering);
    expect(sent).toHaveBeenCalledTimes(1);
  });

  it('거절하면 말풍선도 바구니도 조건도 그대로다', async () => {
    const view = await prepare();
    const before = view.render().chat.messages;
    act(view);
    await settle();
    aiConsent.answer(false);
    await settle();
    expect(sent).not.toHaveBeenCalled();
    expect(view.render().chat.messages).toBe(before);
    expect(view.render().chat.isPending()).toBe(false);
    expect(app.addPlaces).not.toHaveBeenCalled();
    expect(app.setCompanion).not.toHaveBeenCalled();
  });
});

describe('동의를 기다리는 동안', () => {
  it('화면은 보내기 직전에만 바꾸고, 보냈는지 알려 준다', async () => {
    const onStart = vi.fn();
    const view = setup();
    const refused = view.render().chat.send('안녕', { onStart });
    await settle();
    expect(onStart).not.toHaveBeenCalled();
    aiConsent.answer(false);
    expect(await refused).toBe(false);
    expect(onStart).not.toHaveBeenCalled();

    const agreed = view.render().chat.send('안녕', { onStart });
    await settle();
    aiConsent.answer(true);
    expect(await agreed).toBe(true);
    expect(onStart).toHaveBeenCalledTimes(1);
    // 답을 기다리는 동안의 두 번째 말은 보내지 않는다.
    expect(await view.render().chat.send('또')).toBe(false);
  });

  it('그사이 대화가 새로 시작됐으면 보내지 않는다', async () => {
    const view = setup();
    const asked = view.render().chat.send('안녕');
    await settle();
    epoch = 1;
    aiConsent.answer(true);
    expect(await asked).toBe(false);
    expect(sent).not.toHaveBeenCalled();
  });

  it('동의한 뒤에는 그 자리에서 바로 보낸다', async () => {
    const view = setup();
    aiConsent.request('chat');
    await settle();
    aiConsent.answer(true);
    view.render().chat.send('안녕');
    expect(view.render().chat.messages).toHaveLength(1);
  });

  it('미리보기는 서버로 보내는 것이 없어 묻지 않는다', async () => {
    const view = setup();
    view.render().chat.previewPlan();
    await settle();
    expect(aiConsent.getState().asking).toBeNull();
    expect(view.render().chat.messages).toHaveLength(2);
    expect(sent).not.toHaveBeenCalled();
  });
});

describe('답 신고', () => {
  beforeEach(() => {
    vi.mocked(sendReport).mockReset().mockResolvedValue('sent');
  });
  const replyOf = (view: View) => {
    const { chat } = view.render();
    const message = chat.messages.find((m) => m.role === 'dami');
    if (message?.role !== 'dami') throw new Error('답이 없다');
    return { chat, message };
  };

  it('그 답과 바로 앞 질문을 보내고, 접수되면 그 답에만 표시한다', async () => {
    const view = await withReply();
    const { chat, message } = replyOf(view);
    chat.report(message);
    expect(reportSheet.getState()).toMatchObject({
      open: true,
      subject: { target: 'DAMI_REPLY', content: '언제 떠나세요?', question: '하동 가고 싶어요' },
    });
    reportSheet.pickReason('INACCURATE');
    await reportSheet.submit();
    const reported = replyOf(view).message;
    expect(reported).toEqual({ ...message, reported: true });
    // 답 자체는 같은 객체여야 부품과 등장 효과가 다시 시작되지 않는다.
    expect(reported.reply).toBe(message.reply);
  });

  it('실패하면 표시하지 않고, 이미 신고한 답은 창을 열지 않고 알린다', async () => {
    const view = await withReply();
    vi.mocked(sendReport).mockResolvedValueOnce('failed');
    replyOf(view).chat.report(replyOf(view).message);
    reportSheet.pickReason('OTHER');
    await reportSheet.submit();
    expect(replyOf(view).message.reported).toBeUndefined();
    await reportSheet.submit();
    expect(reportSheet.getState().open).toBe(false);

    const { chat, message } = replyOf(view);
    chat.report(message);
    expect(reportSheet.getState()).toMatchObject({
      open: false,
      notice: { text: '이미 신고한 답이에요.' },
    });
    expect(sendReport).toHaveBeenCalledTimes(2);
  });

  it('그사이 새 대화가 되었으면 새 대화의 답에 표시하지 않는다', () => {
    const state = reduceDamiChat(createDamiChatState(), {
      type: 'reported',
      epoch: 9,
      reply: reply(),
    });
    expect(state.messages).toEqual([]);
  });
});
