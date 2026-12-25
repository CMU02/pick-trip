import { describe, expect, it, vi } from 'vitest';
import type { ItineraryStop } from '../types/itinerary';

vi.mock('expo-secure-store', () => ({
  getItemAsync: vi.fn(),
  setItemAsync: vi.fn(),
  deleteItemAsync: vi.fn(),
}));

const { generateItineraryPreview, toSaveBody } = await import('./itineraryService');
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
});
