import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildDamiTrip, sendDamiMessage } from './damiService';

const { post } = vi.hoisted(() => ({ post: vi.fn() }));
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
      styles: ['LESS_WALKING'],
      travelModes: ['CAR'],
      departTime: '09:30',
      basket: [{ contentId: 'a', title: '가', priority: 'MUST_VISIT', stayMinutes: 60 }],
    });
  });

  it('buildDamiTrip_nullDateAndRegion', () => {
    expect(trip).toMatchObject({ region: null, tripDate: null, companion: null, departTime: null });
  });
});
