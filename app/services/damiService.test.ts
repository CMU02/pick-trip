import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildDamiTrip, sendDamiMessage } from './damiService';

const { post, requireConsent } = vi.hoisted(() => ({
  post: vi.fn(),
  requireConsent: vi.fn(async () => {}),
}));
vi.mock('./aiConsent', () => ({ aiConsent: { require: requireConsent } }));
vi.mock('./apiClient', () => ({ apiClient: { post } }));
vi.mock('./deviceId', () => ({ getDeviceId: async () => 'dev-1' }));

const summary = (contentId: string) => ({
  contentId,
  title: `장소${contentId}`,
  contentTypeId: 12,
  address: '주소',
  firstImage: '',
  latitude: 35,
  longitude: 127,
  category: 'NATURE',
  summary: null,
  indoor: false,
  region: 'HADONG',
  visitorStats: null,
});

const trip = buildDamiTrip({
  selectedRegions: [],
  tripDate: null,
  companion: null,
  stylePrefs: [],
  travelModes: [],
  dayStartTimesByDay: {},
  basketItems: [],
});

describe('sendDamiMessage', () => {
  it('AI 이용 동의가 없으면 서버로 보내지 않는다', async () => {
    requireConsent.mockRejectedValueOnce(new Error('동의 없음'));
    await expect(
      sendDamiMessage({ message: '안녕', history: [], trip, today: '2026-10-01' }),
    ).rejects.toThrow('동의 없음');
    expect(post).not.toHaveBeenCalled();
  });

  beforeEach(() => {
    post.mockReset();
    post.mockResolvedValue({
      data: {
        text: '안녕',
        mood: 'happy',
        places: [{ content: summary('1'), reason: '좋아요' }],
        actions: [],
        suggestions: [],
        missing: [],
        readyToPlan: false,
      },
    });
  });

  it('답에 함께 적힌 조사를 앞말에 맞는 것으로 바꾼다', async () => {
    const { data } = await post();
    post.mockResolvedValue({ data: { ...data, text: '카페 B은(는) 1월 11일(월)에 쉬어요.' } });
    const reply = await sendDamiMessage({
      message: '안녕',
      history: [],
      trip,
      today: '2026-12-12',
    });
    expect(reply.text).toBe('카페 B는 1월 11일(월)에 쉬어요.');
  });

  it('sendsDeviceIdHeaderAnd70sTimeout', async () => {
    const input = { message: '안녕', history: [], trip, today: '2026-12-12' };
    await sendDamiMessage(input);
    expect(post).toHaveBeenCalledWith(
      '/dami/messages',
      { ...input, supportedCatalogIds: ['pick-trip:dami-travel/1'] },
      {
        timeout: 70000,
        headers: { 'X-Device-Id': 'dev-1' },
      },
    );
  });

  it('surfaceIsNullWithoutA2ui', async () => {
    const reply = await sendDamiMessage({ message: 'a', history: [], trip, today: '2026-12-12' });
    expect(reply.surface).toBeNull();
    expect('a2ui' in reply).toBe(false);
  });

  it('parsesA2uiIntoSurface', async () => {
    post.mockResolvedValue({
      data: {
        text: '안녕',
        mood: 'happy',
        places: [],
        actions: [],
        suggestions: [],
        missing: [],
        readyToPlan: true,
        a2ui: [
          {
            version: '1.0',
            createSurface: {
              surfaceId: 'dami-1',
              catalogId: 'pick-trip:dami-travel/1',
              components: [
                { id: 'root', component: 'Stack', children: ['c1'] },
                {
                  id: 'c1',
                  component: 'PrimaryButton',
                  intent: 'MAKE_PLAN',
                  action: { event: { name: 'make_plan' } },
                },
              ],
              dataModel: { trip: {}, places: {} },
            },
          },
        ],
      },
    });
    const reply = await sendDamiMessage({ message: 'a', history: [], trip, today: '2026-12-12' });
    expect(reply.surface?.parts).toHaveLength(1);
    expect('a2ui' in reply).toBe(false);
  });

  it('brokenA2uiFallsBackToNullSurface', async () => {
    post.mockResolvedValue({
      data: {
        text: '안녕',
        mood: 'happy',
        places: [{ content: summary('1'), reason: '좋아요' }],
        actions: [],
        suggestions: ['더 보여 줘'],
        missing: [],
        readyToPlan: false,
        a2ui: [{ version: '1.0', createSurface: { catalogId: 'pick-trip:dami-travel/1' } }],
      },
    });
    const reply = await sendDamiMessage({ message: 'a', history: [], trip, today: '2026-12-12' });
    expect(reply.surface).toBeNull();
    expect(reply.places).toHaveLength(1);
    expect(reply.suggestions).toEqual(['더 보여 줘']);
  });

  it('mapsPlacesThroughToContent', async () => {
    const reply = await sendDamiMessage({ message: 'a', history: [], trip, today: '2026-12-12' });
    expect(reply.places[0].content).toMatchObject({ id: '1', name: '장소1' });
    expect(reply.places[0].reason).toBe('좋아요');
  });

  it('mapView is sent only when given', async () => {
    const mapView = { south: 35.1, west: 127.6, north: 35.3, east: 127.8 };
    const base = { message: 'a', history: [], trip, today: '2026-12-12' };

    await sendDamiMessage({ ...base, mapView });
    expect(post.mock.calls[0][1].mapView).toEqual(mapView);

    await sendDamiMessage({ ...base, mapView: null });
    await sendDamiMessage(base);
    expect('mapView' in post.mock.calls[1][1]).toBe(false);
    expect('mapView' in post.mock.calls[2][1]).toBe(false);
  });

  const replyWith = (over: Record<string, unknown>) => {
    post.mockResolvedValue({
      data: {
        text: '안녕',
        mood: 'happy',
        places: [],
        actions: [],
        suggestions: [],
        missing: [],
        readyToPlan: false,
        ...over,
      },
    });
    return sendDamiMessage({ message: 'a', history: [], trip, today: '2026-12-12' });
  };

  it('old server without the new fields: conditions and companionNote are null', async () => {
    const reply = await replyWith({});
    expect(reply.conditions).toBeNull();
    expect(reply.companionNote).toBeNull();
  });

  it('keeps an empty conditions list apart from a missing one', async () => {
    expect((await replyWith({ conditions: [] })).conditions).toEqual([]);
  });

  it('drops unknown and repeated conditions, in display order', async () => {
    const reply = await replyWith({
      conditions: ['COMPANION', 'WEATHER', 'MAP_AREA', 'COMPANION', null],
    });
    expect(reply.conditions).toEqual(['MAP_AREA', 'COMPANION']);
  });

  it('clips companionNote to 20 UTF-16 units without splitting an emoji', async () => {
    expect((await replyWith({ companionNote: ' 친구들과 ' })).companionNote).toBe('친구들과');
    expect((await replyWith({ companionNote: '   ' })).companionNote).toBeNull();
    expect((await replyWith({ companionNote: 3 })).companionNote).toBeNull();
    expect((await replyWith({ companionNote: 'a'.repeat(25) })).companionNote).toHaveLength(20);
    expect((await replyWith({ companionNote: `${'a'.repeat(19)}😀` })).companionNote).toBe(
      'a'.repeat(19),
    );
    expect((await replyWith({ companionNote: `${'a'.repeat(18)}😀` })).companionNote).toBe(
      `${'a'.repeat(18)}😀`,
    );
  });

  it('keeps a known step, and drops an unknown or missing one', async () => {
    expect((await replyWith({ step: 'PLACES' })).step).toBe('PLACES');
    expect((await replyWith({ step: 'LATER' })).step).toBeNull();
    expect((await replyWith({})).step).toBeNull();
  });

  it('keeps the keep-closed mark at the head, otherwise the closed notice at the tail', async () => {
    const keep = `쉬는 곳은 그대로 둘게요.${'가'.repeat(1500)}`;
    const notice = `${'가'.repeat(1500)}소수박물관은 1월 11일에 쉬어요.`;
    await sendDamiMessage({
      message: 'a',
      history: [keep, notice].map((dami) => ({ user: 'u', dami, places: [] })),
      trip,
      today: '2026-12-12',
    });
    const { history } = post.mock.calls[0][1];
    expect(history[0].dami).toBe(keep.slice(0, 1000));
    expect(history[1].dami).toBe(notice.slice(-1000));
  });

  it('truncatesToServerLimits', async () => {
    const turn = (i: number) => ({
      user: 'u'.repeat(1500),
      dami: `d${i}`,
      places: [],
    });
    await sendDamiMessage({
      message: 'm'.repeat(600),
      history: Array.from({ length: 25 }, (_, i) => turn(i)),
      trip,
      today: '2026-12-12',
    });
    const body = post.mock.calls[0][1];
    expect(body.message).toHaveLength(500);
    expect(body.history).toHaveLength(20);
    expect(body.history[0].dami).toBe('d5');
    expect(body.history[0].user).toHaveLength(1000);
  });

  it('truncatesHistoryPlacesAndBasket', async () => {
    const place = { contentId: 'c'.repeat(50), title: 't'.repeat(150), region: 'r'.repeat(30) };
    const basketItem = {
      contentId: 'x'.repeat(50),
      title: 'y'.repeat(150),
      priority: 'must' as const,
      desiredStayMinutes: null,
    };
    const bigTrip = buildDamiTrip({
      selectedRegions: [],
      tripDate: null,
      companion: null,
      stylePrefs: [],
      travelModes: [],
      dayStartTimesByDay: {},
      basketItems: Array.from({ length: 35 }, () => basketItem),
    });
    await sendDamiMessage({
      message: 'a',
      history: [{ user: 'u', dami: null, places: Array.from({ length: 15 }, () => place) }],
      trip: bigTrip,
      today: '2026-12-12',
    });
    const body = post.mock.calls[0][1];
    expect(body.history[0].places).toHaveLength(12);
    expect(body.history[0].places[0]).toEqual({
      contentId: 'c'.repeat(40),
      title: 't'.repeat(100),
      region: 'r'.repeat(20),
    });
    expect(body.trip.basket).toHaveLength(30);
    expect(body.trip.basket[0].contentId).toHaveLength(40);
    expect(body.trip.basket[0].title).toHaveLength(100);
  });
});

describe('buildDamiTrip', () => {
  it('buildDamiTrip_mapsCompanionStylesAndUppercasesRegion', () => {
    const result = buildDamiTrip({
      selectedRegions: ['hadong'],
      tripDate: { startDate: new Date(2026, 11, 20), durationType: '1night', nights: 1 },
      companion: 'with_kids',
      stylePrefs: ['less_walking'],
      travelModes: ['CAR'],
      dayStartTimesByDay: { 1: '09:30' },
      basketItems: [{ contentId: 'a', title: '가', priority: 'must', desiredStayMinutes: 60 }],
    });
    expect(result).toEqual({
      region: 'HADONG',
      tripDate: { startDate: '2026-12-20', nights: 1 },
      companion: 'WITH_CHILD',
      companionNote: null,
      styles: ['LESS_WALKING'],
      travelModes: ['CAR'],
      departTime: '09:30',
      basket: [{ contentId: 'a', title: '가', priority: 'MUST_VISIT', stayMinutes: 60 }],
    });
  });

  it('sends companionNote only while no companion is chosen', () => {
    const state = {
      selectedRegions: [],
      tripDate: null,
      stylePrefs: [],
      travelModes: [],
      dayStartTimesByDay: {},
      basketItems: [],
      companionNote: '친구들과',
    };
    expect(buildDamiTrip({ ...state, companion: null }).companionNote).toBe('친구들과');
    expect(buildDamiTrip({ ...state, companion: 'with_kids' }).companionNote).toBeNull();
  });

  it('buildDamiTrip_nullDateAndRegion', () => {
    expect(trip).toMatchObject({ region: null, tripDate: null, companion: null, departTime: null });
  });
});
