import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchRecommendations } from './recommendationService';

const { post } = vi.hoisted(() => ({ post: vi.fn() }));
vi.mock('./apiClient', () => ({ apiClient: { post } }));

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

describe('fetchRecommendations', () => {
  beforeEach(() => {
    post.mockReset();
    post.mockResolvedValue({ data: { items: [] } });
  });

  it('입력을 서버 요청 body로 변환한다', async () => {
    await fetchRecommendations({
      regionId: 'hadong',
      nights: 1,
      travelDate: '2026-12-20',
      companion: 'with_kids',
      stylePrefs: ['nature_focused'],
      excludeContentIds: ['a'],
    });
    expect(post).toHaveBeenCalledWith('/recommendations', {
      region: 'HADONG',
      duration: 2,
      travelDate: '2026-12-20',
      conditions: ['WITH_CHILD', 'NATURE_FOCUSED'],
      excludeContentIds: ['a'],
    });
  });

  it('category는 대문자로 보낸다', async () => {
    await fetchRecommendations({
      regionId: 'hadong',
      nights: 0,
      travelDate: null,
      companion: null,
      stylePrefs: [],
      excludeContentIds: [],
      category: 'nature',
    });
    expect(post.mock.calls[0][1].category).toBe('NATURE');
  });

  it('우선순위와 콘텐츠를 앱 모델로 변환한다', async () => {
    post.mockResolvedValue({
      data: {
        items: [
          { content: summary('1'), priority: 'MUST_VISIT', reason: 'r1' },
          { content: summary('2'), priority: 'PREFERRED', reason: 'r2' },
          { content: summary('3'), priority: 'OPTIONAL', reason: 'r3' },
        ],
      },
    });
    const result = await fetchRecommendations({
      regionId: 'hadong',
      nights: 0,
      travelDate: null,
      companion: null,
      stylePrefs: [],
      excludeContentIds: [],
    });
    expect(result.map((r) => r.priority)).toEqual(['must', 'good', 'optional']);
    expect(result[0].reason).toBe('r1');
    expect(result[0].content).toMatchObject({ id: '1', regionId: 'hadong', category: 'nature' });
  });
});
