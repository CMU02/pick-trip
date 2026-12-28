import { beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultStayMinutes } from '../utils/stayDuration';
import {
  fetchContentDetail,
  fetchContentSummaries,
  fetchContents,
  fetchNearbyContents,
  toContent,
} from './contentService';

// vi.mock은 import보다 먼저 끌어올려지므로 mock 함수도 vi.hoisted로 함께 끌어올린다.
const { get, post } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('./apiClient', () => ({ apiClient: { get, post } }));

function page(totalCount: number, size: number) {
  return { data: { totalCount, page: 0, size, items: [] } };
}

describe('fetchContents', () => {
  beforeEach(() => get.mockReset());

  it('지역 하나면 20개씩 요청한다', async () => {
    get.mockResolvedValue(page(100, 20));
    await fetchContents(['hadong'], 0);
    expect(get).toHaveBeenCalledWith('/contents', {
      params: { region: 'HADONG', page: 0, size: 20 },
    });
  });

  // 지역마다 20개씩 받으면 3개 지역 선택 시 한 번에 60개를 그린다 — 합계가 20개 남짓이 되게 나눈다.
  it('splitAcrossRegions면 지역 3개일 때 지역당 7개씩 요청한다', async () => {
    get.mockResolvedValue(page(100, 7));
    await fetchContents(['hadong', 'yeongju', 'yecheon'], 0, true);
    expect(get).toHaveBeenCalledTimes(3);
    for (const call of get.mock.calls) expect(call[1].params.size).toBe(7);
  });

  // 장소 추가 후보·홈 FOR YOU는 첫 페이지만 쓰므로 나누면 후보가 줄어든다.
  it('기본값은 지역 수와 상관없이 지역당 20개씩 요청한다', async () => {
    get.mockResolvedValue(page(100, 20));
    await fetchContents(['hadong', 'yeongju', 'yecheon'], 0);
    expect(get).toHaveBeenCalledTimes(3);
    for (const call of get.mock.calls) expect(call[1].params.size).toBe(20);
  });

  it('hasMore는 지역별 크기로 계산한다', async () => {
    get.mockResolvedValue(page(14, 7));
    expect((await fetchContents(['hadong', 'yeongju', 'yecheon'], 0, true)).hasMore).toBe(true);
    expect((await fetchContents(['hadong', 'yeongju', 'yecheon'], 1, true)).hasMore).toBe(false);
  });
});

describe('fetchContentSummaries', () => {
  const row = {
    contentId: 'a',
    title: '쌍계사',
    contentTypeId: 12,
    address: '경남',
    firstImage: '',
    latitude: 35.1,
    longitude: 127.6,
    category: 'FOOD',
    summary: null,
    indoor: false,
    region: 'HADONG',
    visitorStats: null,
  };

  beforeEach(() => {
    post.mockReset();
  });

  it('일괄 조회 API를 한 번 부르고 Content 배열로 바꾼다', async () => {
    post.mockResolvedValue({ data: { items: [row] } });
    const result = await fetchContentSummaries(['a', 'b']);
    expect(post).toHaveBeenCalledWith('/contents/summaries', { contentIds: ['a', 'b'] });
    expect(result.map((c) => c.id)).toEqual(['a']);
  });

  it('빈 배열이면 호출하지 않는다', async () => {
    expect(await fetchContentSummaries([])).toEqual([]);
    expect(post).not.toHaveBeenCalled();
  });
});

describe('toContent 체류 시간과 매장 표시', () => {
  const base = {
    contentId: 'a',
    title: '쌍계사',
    contentTypeId: 12,
    address: '경남',
    firstImage: '',
    latitude: 35.1,
    longitude: 127.6,
    category: 'NATURE',
    summary: null,
    indoor: false,
    region: 'HADONG',
    visitorStats: null,
  };

  it('서버 기본 체류 시간(분)으로 바구니 스테퍼가 시작한다', () => {
    const content = toContent({ ...base, defaultStayMinutes: 120 });
    expect(content.stayDuration).toBe('120분');
    expect(defaultStayMinutes(content.stayDuration)).toBe(120);
  });

  it('필드가 없거나 null이면 비워 둔다(앱 기본값 60분)', () => {
    expect(toContent(base).stayDuration).toBeNull();
    expect(toContent({ ...base, defaultStayMinutes: null }).stayDuration).toBeNull();
  });

  it('매장 표시를 옮기고, 없으면(예전 서버) 매장이 아닌 것으로 본다', () => {
    expect(toContent({ ...base, everydayStore: true }).everydayStore).toBe(true);
    expect(toContent(base).everydayStore).toBe(false);
  });
});

describe('실내 표시에 쓰는 값', () => {
  const temple = {
    contentId: 'a',
    title: '부석사',
    contentTypeId: 12,
    address: '경북',
    latitude: 36.9,
    longitude: 128.6,
    category: 'CULTURE',
    summary: null,
    indoor: true,
    region: 'YEONGJU',
    visitorStats: null,
  };

  // indoor는 찜 요청에도 실리므로 받은 값을 고치지 않는다.
  it('목록과 상세 모두 관광타입을 옮기고 indoor는 받은 그대로 둔다', async () => {
    get.mockResolvedValue({ data: { ...temple, images: [] } });

    const expected = { contentTypeId: 12, indoor: true };
    expect(toContent({ ...temple, firstImage: '' })).toMatchObject(expected);
    expect(await fetchContentDetail('a')).toMatchObject(expected);
  });
});

describe('fetchContentSummaries 분할', () => {
  beforeEach(() => {
    post.mockReset();
  });

  it('31개면 30개 + 1개로 나눠 부르고 입력 순서대로 이어 붙인다', async () => {
    const ids = Array.from({ length: 31 }, (_, i) => `id${i}`);
    post.mockImplementation(async (_url: string, body: { contentIds: string[] }) => ({
      data: {
        items: body.contentIds.map((contentId) => ({
          contentId,
          title: contentId,
          contentTypeId: 12,
          address: '',
          firstImage: '',
          latitude: 1,
          longitude: 1,
          category: 'FOOD',
          summary: null,
          indoor: false,
          region: 'HADONG',
          visitorStats: null,
        })),
      },
    }));
    const result = await fetchContentSummaries(ids);
    expect(post).toHaveBeenCalledTimes(2);
    expect(post.mock.calls[0][1].contentIds).toHaveLength(30);
    expect(post.mock.calls[1][1].contentIds).toEqual(['id30']);
    expect(result.map((c) => c.id)).toEqual(ids);
  });
});

describe('축제 기간', () => {
  const detail = {
    contentId: 'a',
    title: '벚꽃 축제',
    address: '경남',
    latitude: 35.1,
    longitude: 127.6,
    summary: null,
    category: 'FESTIVAL',
    indoor: false,
    region: 'HADONG',
    images: [],
    useTime: null,
    restDate: null,
    parking: null,
    stayDuration: null,
    reservationRequired: null,
    visitorStats: null,
  };

  it('상세 응답의 기간을 옮기고, 예전 서버면 null이다', async () => {
    get.mockResolvedValue({
      data: { ...detail, eventStartDate: '2027-03-28', eventEndDate: '2027-04-05' },
    });
    expect(await fetchContentDetail('a')).toMatchObject({
      eventStartDate: '2027-03-28',
      eventEndDate: '2027-04-05',
    });

    get.mockResolvedValue({ data: detail });
    expect(await fetchContentDetail('a')).toMatchObject({
      eventStartDate: null,
      eventEndDate: null,
    });
  });
});

describe('사진 주소', () => {
  const HTTP = 'http://tong.visitkorea.or.kr/a.jpg';
  const HTTPS = 'https://tong.visitkorea.or.kr/a.jpg';
  const row = {
    contentId: 'a',
    title: '동정호',
    address: '경남',
    latitude: 35.1,
    longitude: 127.6,
    category: 'NATURE',
    summary: null,
    region: 'HADONG',
  };

  it('목록 응답의 http 주소를 https로 바꾼다', () => {
    const content = toContent({
      ...row,
      contentTypeId: 12,
      firstImage: HTTP,
      indoor: false,
      visitorStats: null,
    });
    expect(content).toMatchObject({ imageUrl: HTTPS, images: [HTTPS] });
  });

  it('상세 응답은 빈 주소를 빼고 모두 https로 바꾼다', async () => {
    get.mockResolvedValue({
      data: { ...row, images: [{ imageUrl: '' }, { imageUrl: HTTP }], visitorStats: null },
    });
    expect(await fetchContentDetail('a')).toMatchObject({ imageUrl: HTTPS, images: [HTTPS] });
  });

  it('근처 장소 응답도 https로 바꾼다', async () => {
    get.mockResolvedValue({ data: { items: [{ ...row, firstImage: HTTP }] } });
    expect((await fetchNearbyContents('a'))[0].imageUrl).toBe(HTTPS);
  });
});
