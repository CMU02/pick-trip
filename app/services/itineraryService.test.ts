import { describe, expect, it, vi } from 'vitest';
import type { ItineraryStop, ItineraryVariant } from '../types/itinerary';
import type { DayRoute } from '../types/route';
import { currentMetrics } from '../utils/itineraryTravel';

const { requireConsent } = vi.hoisted(() => ({ requireConsent: vi.fn(async () => {}) }));
vi.mock('./aiConsent', () => ({ aiConsent: { require: requireConsent } }));
vi.mock('expo-secure-store', () => ({
  getItemAsync: vi.fn(),
  setItemAsync: vi.fn(),
  deleteItemAsync: vi.fn(),
}));

const { generateItineraryPreview, getItineraryPlan, toSaveBody, updateItineraryPlan } =
  await import('./itineraryService');
const { addStop, moveStop, removeStop, withTravelTimes } = await import('./scheduleActions');
const { apiClient } = await import('./apiClient');

function stop(contentId: string, day: number): ItineraryStop {
  return {
    contentId,
    day,
    startTime: '10:00',
    endTime: '12:00',
    reason: '이유',
    addedByAi: false,
    addedForRest: false,
  };
}

const base = {
  title: '영주 여행',
  region: 'yeongju',
  travelDate: '2026-10-05',
  duration: 1,
  stops: [stop('a', 1), stop('b', 2)],
  titleByContentId: { a: '노계서원', b: '' },
};

describe('toSaveBody', () => {
  it('박 수를 서버 일수로 바꾼다', () => {
    expect(toSaveBody(base).duration).toBe(2);
  });

  // 서버는 duration을 필수로 받는다. 날짜를 안 고른 채 저장하면 박 수가 null이라
  // 예전엔 null을 보내 400(입력값을 확인해주세요)이 났다 — 일정의 일수로 채운다.
  it('박 수가 없으면 일정의 마지막 일차를 일수로 보낸다', () => {
    expect(toSaveBody({ ...base, travelDate: null, duration: null }).duration).toBe(2);
    // 장소 수(3)와 구분되도록 일차를 건너뛴 일정으로도 확인한다.
    const stops = [stop('a', 1), stop('b', 3), stop('c', 3)];
    expect(toSaveBody({ ...base, travelDate: null, duration: null, stops }).duration).toBe(3);
  });

  it('지역은 대문자 enum으로 보낸다', () => {
    expect(toSaveBody(base).region).toBe('YEONGJU');
  });

  it('이름을 모르는 장소는 빈 문자열 대신 title을 null로 보낸다', () => {
    const items = toSaveBody(base).days.flatMap((d) => d.items);
    expect(items.find((i) => i.contentId === 'b')?.title).toBeNull();
  });

  it('장소별 메모는 저장 요청에 싣지 않는다', () => {
    const stops = [{ ...stop('a', 1), notes: ['방문 예정일이 휴무일입니다.'] }];
    expect(toSaveBody({ ...base, stops }).days[0].items[0]).not.toHaveProperty('notes');
  });

  it('제목 앞뒤 공백을 지운다', () => {
    expect(toSaveBody({ ...base, title: '  영주 여행 ' }).title).toBe('영주 여행');
  });

  it('고른 안의 이동 수단을 싣는다', () => {
    expect(toSaveBody({ ...base, travelMode: 'TRANSIT' })).toHaveProperty('travelMode', 'TRANSIT');
  });

  // 수정 요청에 이 키가 없어야 서버가 저장된 이동 수단을 유지한다.
  it('이동 수단을 모르면 요청에서 뺀다', () => {
    expect(toSaveBody(base)).not.toHaveProperty('travelMode');
    expect(toSaveBody({ ...base, travelMode: undefined })).not.toHaveProperty('travelMode');
  });

  // 보내는 JSON을 본다. 값이 undefined인 키는 여기서 빠진다.
  const sentItem = (times: { startTime: string; endTime: string }) =>
    JSON.parse(JSON.stringify(toSaveBody({ ...base, stops: [{ ...stop('a', 1), ...times }] })))
      .days[0].items[0];

  it('방문 시각을 저장 요청에 싣는다', () => {
    expect(sentItem({ startTime: '11:27', endTime: '12:40' })).toMatchObject({
      startTime: '11:27',
      endTime: '12:40',
    });
  });

  it('빈 시각은 요청에서 뺀다', () => {
    const blank = sentItem({ startTime: '', endTime: '' });
    expect(blank).not.toHaveProperty('startTime');
    expect(blank).not.toHaveProperty('endTime');

    const overnight = sentItem({ startTime: '23:30', endTime: '' });
    expect(overnight.startTime).toBe('23:30');
    expect(overnight).not.toHaveProperty('endTime');
  });
});

describe('저장한 일정의 방문 시각', () => {
  const savedResponse = (items: object[]) => ({
    data: {
      itineraryId: 'it-1',
      title: '영주 여행',
      region: 'YEONGJU',
      travelDate: null,
      duration: 1,
      days: [{ dayIndex: 1, items }],
    },
  });
  const savedItem = (contentId: string, order: number, times: object) => ({
    contentId,
    title: contentId,
    order,
    reason: '이유',
    ...times,
  });
  const timesOf = (stops: ItineraryStop[]) =>
    stops.map((s) => [s.contentId, s.startTime, s.endTime]);

  it('서버가 준 시각을 그대로 쓴다', async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValue(
      savedResponse([
        savedItem('b', 1, { startTime: '11:27', endTime: '12:40' }),
        savedItem('a', 0, { startTime: '09:00', endTime: '10:30' }),
      ]),
    );

    expect(timesOf((await getItineraryPlan('it-1')).stops)).toEqual([
      ['a', '09:00', '10:30'],
      ['b', '11:27', '12:40'],
    ]);
  });

  it('시각이 없으면 지어내지 않고 비운다', async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValue(
      savedResponse([savedItem('a', 0, { startTime: null, endTime: null }), savedItem('b', 1, {})]),
    );

    expect(timesOf((await getItineraryPlan('it-1')).stops)).toEqual([
      ['a', '', ''],
      ['b', '', ''],
    ]);
  });

  it('다시 열어 고쳐 저장해도 시각이 유지된다', async () => {
    const response = savedResponse([
      savedItem('a', 0, { startTime: '09:00', endTime: '10:30' }),
      savedItem('b', 1, { startTime: '11:27', endTime: '12:40' }),
    ]);
    vi.spyOn(apiClient, 'get').mockResolvedValue(response);
    const patch = vi.spyOn(apiClient, 'patch').mockResolvedValue(response);

    const opened = await getItineraryPlan('it-1');
    await updateItineraryPlan('it-1', { ...base, stops: opened.stops });

    const body = patch.mock.calls[0][1] as ReturnType<typeof toSaveBody>;
    expect(body.days[0].items.map((i) => [i.startTime, i.endTime])).toEqual([
      ['09:00', '10:30'],
      ['11:27', '12:40'],
    ]);
  });
});

describe('하루 이동 합계', () => {
  const item = (contentId: string, order: number, startTime: string, endTime: string) => ({
    contentId,
    title: contentId,
    order,
    reason: '이유',
    startTime,
    endTime,
  });
  const days = [
    {
      dayIndex: 1,
      items: [item('a', 0, '09:00', '10:00'), item('b', 1, '10:40', '11:40')],
      totalTravelMinutes: 40,
      totalTravelKm: 20.5,
    },
    {
      dayIndex: 2,
      items: [item('c', 0, '09:00', '10:00'), item('d', 1, '10:15', '11:00')],
      totalTravelMinutes: 15,
      totalTravelKm: 7.25,
    },
  ];
  const saved = { itineraryId: 'it-1', title: '영주 여행', region: 'YEONGJU', travelDate: null };
  const open = async (savedDays: object[] = days) => {
    vi.spyOn(apiClient, 'get').mockResolvedValue({
      data: { ...saved, duration: 2, days: savedDays },
    });
    return getItineraryPlan('it-1');
  };
  // 보내는 JSON에서 본다. 값이 undefined인 키는 여기서 빠진다.
  const sentTotals = (
    stops: ItineraryStop[],
    source?: Parameters<typeof toSaveBody>[0]['source'],
  ) =>
    JSON.parse(JSON.stringify(toSaveBody({ ...base, stops, source }))).days.map(
      (day: { totalTravelMinutes?: number; totalTravelKm?: number }) => [
        day.totalTravelMinutes,
        day.totalTravelKm,
      ],
    );
  const DAY1 = [40, 20.5];
  const DAY2 = [15, 7.25];
  const NONE = [undefined, undefined];

  it('새로 만든 안의 합계를 저장 요청에 싣는다', async () => {
    const generated = days.map((day) => ({
      ...day,
      items: day.items.map((i) => ({ ...i, addedByAi: false, addedForRest: false })),
    }));
    vi.spyOn(apiClient, 'post').mockResolvedValue({
      data: {
        region: 'YEONGJU',
        travelDate: null,
        duration: 2,
        variants: [
          { label: '', travelMode: 'TRANSIT', title: '', days: generated, adjustments: [] },
        ],
        suggestions: [],
      },
    });
    const [variant] = (await generateItineraryPreview()).variants;
    expect(sentTotals(variant.stops, variant)).toEqual([DAY1, DAY2]);
  });

  // 수정 요청은 일정 전체를 바꾸므로, 싣지 않으면 저장된 합계가 지워진다.
  it('저장한 일정을 고치지 않고 다시 보내면 합계가 유지된다', async () => {
    const plan = await open();
    expect(sentTotals(plan.stops, plan)).toEqual([DAY1, DAY2]);
  });

  it('순서를 바꾼 날의 합계만 뺀다', async () => {
    const plan = await open();
    expect(sentTotals(moveStop(plan.stops, 'b', 'up'), plan)).toEqual([NONE, DAY2]);
  });

  // 마지막 장소를 빼면 남은 장소의 시각은 그대로다.
  it('마지막 장소를 뺀 날의 합계도 뺀다', async () => {
    const plan = await open();
    expect(sentTotals(removeStop(plan.stops, 'd'), plan)).toEqual([DAY1, NONE]);
  });

  // 되돌려도 시각은 자동차 시간으로 다시 매겨져 대중교통 합계와 맞지 않는다.
  it('순서를 바꿨다 되돌려도 시각이 달라졌으면 뺀다', async () => {
    const plan = await open();
    const restored = moveStop(moveStop(plan.stops, 'b', 'up'), 'a', 'up');
    const route = (durationMinutes: number) => ({
      1: {
        distanceBasis: 'ROAD' as const,
        legs: [{ fromContentId: 'a', toContentId: 'b', distanceKm: 12, durationMinutes }],
        totalDistanceKm: 12,
        totalDurationMinutes: durationMinutes,
        road: null,
      },
    });
    expect(sentTotals(withTravelTimes(restored, route(23)), plan)).toEqual([NONE, DAY2]);
    expect(sentTotals(withTravelTimes(restored, route(40)), plan)).toEqual([DAY1, DAY2]);
  });

  it('합계를 모르면 지어내지 않고 뺀다', async () => {
    const plan = await open([
      { ...days[0], totalTravelMinutes: null, totalTravelKm: null },
      { dayIndex: 2, items: days[1].items },
    ]);
    expect(sentTotals(plan.stops, plan)).toEqual([NONE, NONE]);
    expect(sentTotals(plan.stops)).toEqual([NONE, NONE]);
  });

  it('이동이 없는 날의 0도 그대로 싣는다', async () => {
    const plan = await open([
      { dayIndex: 1, items: [days[0].items[0]], totalTravelMinutes: 0, totalTravelKm: 0 },
    ]);
    expect(sentTotals(plan.stops, plan)).toEqual([[0, 0]]);
  });
});

describe('저장한 일정의 이동 수단', () => {
  const open = (extra: object) => {
    const response = {
      data: {
        itineraryId: 'it-1',
        title: '영주 여행',
        region: 'YEONGJU',
        travelDate: null,
        duration: 1,
        days: [],
        ...extra,
      },
    };
    vi.spyOn(apiClient, 'get').mockResolvedValue(response);
    return getItineraryPlan('it-1');
  };

  it('서버가 준 값을 읽고, 없으면 모르는 것으로 둔다', async () => {
    expect((await open({ travelMode: 'TRANSIT' })).travelMode).toBe('TRANSIT');
    expect((await open({ travelMode: null })).travelMode).toBeNull();
    expect((await open({})).travelMode).toBeNull();
  });

  it('읽은 값을 수정 요청에 싣지 않는다', async () => {
    const plan = await open({ travelMode: 'TRANSIT' });
    expect(toSaveBody({ ...base, source: plan })).not.toHaveProperty('travelMode');
  });
});

describe('장소별 저장 값', () => {
  const item = (contentId: string, order: number, startTime: string, endTime: string) => ({
    contentId,
    title: `${contentId} 이름`,
    order,
    reason: '이유',
    startTime,
    endTime,
    elevationGainMeters: 0,
    inclinePenaltyMinutes: 0,
  });
  const items = [
    item('a', 0, '09:00', '10:00'),
    { ...item('b', 1, '10:40', '11:40'), elevationGainMeters: 120.5, inclinePenaltyMinutes: 12 },
    { ...item('c', 2, '12:00', '13:00'), elevationGainMeters: 30, inclinePenaltyMinutes: 3 },
    { ...item('d', 3, '13:20', '14:00'), elevationGainMeters: 45, inclinePenaltyMinutes: 5 },
  ];
  const open = async (savedItems: object[] = items) => {
    vi.spyOn(apiClient, 'get').mockResolvedValue({
      data: {
        itineraryId: 'it-1',
        title: '영주 여행',
        region: 'YEONGJU',
        travelDate: null,
        duration: 1,
        days: [{ dayIndex: 1, items: savedItems }],
      },
    });
    return getItineraryPlan('it-1');
  };
  type SentItem = {
    contentId: string;
    title: string | null;
    pinned: boolean;
    elevationGainMeters?: number;
    inclinePenaltyMinutes?: number;
  };
  const sent = (input: Partial<Parameters<typeof toSaveBody>[0]>): SentItem[] =>
    JSON.parse(JSON.stringify(toSaveBody({ ...base, titleByContentId: {}, ...input }))).days[0]
      .items;
  const inclines = (sentItems: SentItem[]) =>
    sentItems.map((i) => [i.contentId, i.elevationGainMeters, i.inclinePenaltyMinutes]);

  it('새로 만든 안의 오르막 값을 저장 요청에 싣는다', async () => {
    const generated = items.map((i) => ({ ...i, addedByAi: false, addedForRest: false }));
    vi.spyOn(apiClient, 'post').mockResolvedValue({
      data: {
        region: 'YEONGJU',
        travelDate: null,
        duration: 1,
        variants: [
          {
            label: '',
            travelMode: 'TRANSIT',
            title: '',
            days: [{ dayIndex: 1, items: generated }],
            adjustments: [],
          },
        ],
        suggestions: [],
      },
    });
    const [variant] = (await generateItineraryPreview()).variants;
    expect(inclines(sent({ stops: variant.stops, source: variant }))).toEqual([
      ['a', 0, 0],
      ['b', 120.5, 12],
      ['c', 30, 3],
      ['d', 45, 5],
    ]);
  });

  it('저장한 일정을 고치지 않고 다시 보내면 오르막 값이 유지된다', async () => {
    const plan = await open();
    expect(inclines(sent({ stops: plan.stops, source: plan }))).toEqual([
      ['a', 0, 0],
      ['b', 120.5, 12],
      ['c', 30, 3],
      ['d', 45, 5],
    ]);
  });

  // 앞 장소에서 오는 길의 값이라, 순서가 달라진 곳부터는 맞지 않는다.
  it('순서를 바꾸면 달라진 곳부터 오르막 값을 뺀다', async () => {
    const plan = await open();
    expect(inclines(sent({ stops: moveStop(plan.stops, 'd', 'up'), source: plan }))).toEqual([
      ['a', 0, 0],
      ['b', 120.5, 12],
      ['d', undefined, undefined],
      ['c', undefined, undefined],
    ]);
  });

  it('장소를 빼면 그다음 장소부터 오르막 값을 뺀다', async () => {
    const plan = await open();
    expect(inclines(sent({ stops: removeStop(plan.stops, 'c'), source: plan }))).toEqual([
      ['a', 0, 0],
      ['b', 120.5, 12],
      ['d', undefined, undefined],
    ]);
  });

  it('서버가 준 일정을 모르면 오르막 값을 지어내지 않는다', async () => {
    const plan = await open();
    expect(inclines(sent({ stops: plan.stops })).flatMap((i) => i.slice(1))).toEqual(
      Array(8).fill(undefined),
    );
  });

  // 고정은 장소에 붙은 값이라 순서와 상관없다.
  it('웹에서 고정한 장소는 순서를 바꿔도 고정으로 보낸다', async () => {
    const plan = await open(items.map((i) => ({ ...i, pinned: i.contentId === 'b' })));
    const pinned = (stops: ItineraryStop[]) =>
      sent({ stops, source: plan })
        .filter((i) => i.pinned)
        .map((i) => i.contentId);
    expect(pinned(plan.stops)).toEqual(['b']);
    expect(pinned(moveStop(plan.stops, 'b', 'up'))).toEqual(['b']);
  });

  it('새로 넣은 장소는 고정하지 않은 것으로 보낸다', async () => {
    const plan = await open();
    const stops = addStop(plan.stops, 'e', 1);
    expect(sent({ stops, source: plan }).map((i) => i.pinned)).toEqual(Array(5).fill(false));
  });

  // 장소 정보를 아직 못 불러왔거나 없어진 장소라도, 저장된 이름은 지우지 않는다.
  it('장소 이름을 모르면 저장된 이름을 보낸다', async () => {
    const plan = await open();
    const titles = sent({
      stops: plan.stops,
      source: plan,
      titleByContentId: { a: '새 이름', b: '' },
    }).map((i) => i.title);
    expect(titles).toEqual(['새 이름', 'b 이름', 'c 이름', 'd 이름']);
  });
});

describe('generateItineraryPreview', () => {
  const variant = {
    label: '자동차 힐링 루트',
    travelMode: 'CAR',
    title: '영주 여행',
    days: [],
    adjustments: [],
    metrics: {},
  };
  const response = (extra: object) => ({
    data: {
      region: 'YEONGJU',
      travelDate: null,
      duration: 1,
      variants: [{ ...variant, ...extra }],
      suggestions: [],
    },
  });

  it('AI 이용 동의가 없으면 서버로 보내지 않는다', async () => {
    const post = vi.spyOn(apiClient, 'post').mockResolvedValue(response({}));
    post.mockClear();
    requireConsent.mockRejectedValueOnce(new Error('동의 없음'));
    await expect(generateItineraryPreview()).rejects.toThrow('동의 없음');
    expect(post).not.toHaveBeenCalled();
  });

  it('안별 넣지 못한 장소를 그대로 옮긴다', async () => {
    const unplaced = [
      { contentId: '1', title: '의신마을', reasonCode: 'CLOSED', message: '모두 휴무예요.' },
    ];
    vi.spyOn(apiClient, 'post').mockResolvedValue(response({ unplaced }));

    expect((await generateItineraryPreview()).variants[0].unplaced).toEqual(unplaced);
  });

  it('구버전 서버가 unplaced를 안 보내면 빈 배열로 채운다', async () => {
    vi.spyOn(apiClient, 'post').mockResolvedValue(response({}));

    expect((await generateItineraryPreview()).variants[0].unplaced).toEqual([]);
  });

  const item = {
    contentId: '1',
    title: '강문화전시관',
    order: 0,
    reason: '이유',
    startTime: '10:00',
    endTime: '11:30',
    addedByAi: false,
    addedForRest: false,
  };
  const withItem = (extra: object) =>
    response({ days: [{ dayIndex: 1, items: [{ ...item, ...extra }] }] });

  it('장소별 메모를 옮긴다', async () => {
    const notes = ['방문 예정일이 휴무일입니다.'];
    vi.spyOn(apiClient, 'post').mockResolvedValue(withItem({ notes }));

    expect((await generateItineraryPreview()).variants[0].stops[0].notes).toEqual(notes);
  });

  it('구버전 서버가 notes를 안 보내면 메모 없이 옮긴다', async () => {
    vi.spyOn(apiClient, 'post').mockResolvedValue(withItem({}));

    expect((await generateItineraryPreview()).variants[0].stops[0].notes).toBeUndefined();
  });

  // 서버는 시간표를 짜지 못하면 AI 순서만 주고 시각을 비운다. 합계는 0으로 온다.
  describe('시각이 빈 안', () => {
    const openUntimed = async (travelMode: string, transitCost = 0) => {
      const day = (dayIndex: number, contentIds: string[]) => ({
        dayIndex,
        items: contentIds.map((contentId, i) => ({
          ...item,
          contentId,
          order: i + 1,
          startTime: null,
          endTime: null,
        })),
        totalTravelMinutes: 0,
        totalTravelKm: 0,
      });
      vi.spyOn(apiClient, 'post').mockResolvedValue(
        response({
          travelMode,
          days: [day(1, ['a', 'b', 'c']), day(2, ['d', 'e'])],
          metrics: {
            totalTravelMinutes: 0,
            totalWalkingMinutes: 12,
            totalTransitCost: transitCost,
          },
        }),
      );
      return (await generateItineraryPreview()).variants[0];
    };
    const roadOf = (stops: ItineraryStop[], day: number): DayRoute => {
      const ids = stops.filter((s) => s.day === day).map((s) => s.contentId);
      const legs = ids.slice(1).map((toContentId, i) => ({
        fromContentId: ids[i],
        toContentId,
        distanceKm: 5,
        durationMinutes: 10,
      }));
      return {
        distanceBasis: 'ROAD',
        legs,
        totalDistanceKm: 5 * legs.length,
        totalDurationMinutes: 10 * legs.length,
        road: null,
      };
    };

    it('시각을 지어내지 않고 비운다', async () => {
      const { stops } = await openUntimed('CAR');
      expect(stops.map((s) => [s.startTime, s.endTime])).toEqual(Array(5).fill(['', '']));
    });

    it('모르는 이동 합계와 자동차 교통비를 0으로 두지 않는다', async () => {
      const { stops, travelByDay, metrics } = await openUntimed('CAR');
      expect(metrics).toMatchObject({ totalTravelMinutes: null, totalTransitCost: null });
      const body = JSON.parse(
        JSON.stringify(toSaveBody({ ...base, stops, source: { stops, travelByDay } })),
      );
      for (const day of body.days) {
        expect(day).not.toHaveProperty('totalTravelMinutes');
        expect(day).not.toHaveProperty('totalTravelKm');
      }
    });

    // 대중교통의 도보와 교통비는 시간표가 아니라 구간 거리와 승차 횟수로 낸 값이다.
    it('대중교통의 도보와 교통비는 그대로 둔다', async () => {
      const { metrics } = await openUntimed('TRANSIT', 3000);
      expect(metrics).toMatchObject({
        totalTravelMinutes: null,
        totalWalkingMinutes: 12,
        totalTransitCost: 3000,
      });
    });

    const shownMetrics = (
      variant: ItineraryVariant,
      stops: ItineraryStop[],
      routes: Record<number, DayRoute | null> = { 1: roadOf(stops, 1), 2: roadOf(stops, 2) },
    ) => currentMetrics(withTravelTimes(stops, routes), routes, variant);

    // 구간마다 "차로 10분"이 보이므로 위쪽 합계도 고치기 전후로 똑같이 보여야 한다.
    it('자동차 이동 시간은 고치기 전에도, 고쳤다 되돌려도 구간을 더한 값이다', async () => {
      const variant = await openUntimed('CAR');
      const moved = moveStop(variant.stops, 'a', 'down');
      const restored = moveStop(moved, 'a', 'up');
      for (const stops of [variant.stops, moved, restored]) {
        expect(stops.every((s) => s.startTime === '' && s.endTime === '')).toBe(true);
        expect(shownMetrics(variant, stops).totalTravelMinutes).toBe(30);
      }
      expect(shownMetrics(variant, removeStop(moved, 'c')).totalTravelMinutes).toBe(20);
    });

    it('한 날이라도 길을 모르면 나머지만 더하지 않는다', async () => {
      const variant = await openUntimed('CAR');
      const routes = { 1: roadOf(variant.stops, 1), 2: null };
      expect(shownMetrics(variant, variant.stops, routes).totalTravelMinutes).toBeNull();
    });

    it('장소를 더해도 시각을 지어내지 않는다', async () => {
      const { stops } = await openUntimed('CAR');
      const added = addStop(stops, 'f', 1).find((s) => s.contentId === 'f');
      expect(added).toMatchObject({ startTime: '', endTime: '' });
    });

    it('고치지 않은 대중교통은 도보와 교통비를 그대로 보여 준다', async () => {
      const variant = await openUntimed('TRANSIT', 3000);
      expect(shownMetrics(variant, variant.stops)).toMatchObject({
        totalTravelMinutes: null,
        totalWalkingMinutes: 12,
        totalTransitCost: 3000,
      });
    });
  });
});
