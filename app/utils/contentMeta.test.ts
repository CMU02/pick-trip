import { buildContentMeta } from './contentMeta';

const base = {
  regionId: 'hadong',
  category: 'food' as const,
  address: '경남 하동군 화개면 쌍계로 15',
  indoor: false,
};

describe('buildContentMeta', () => {
  it('카테고리와 읍면을 잇는다', () => {
    expect(buildContentMeta(base)).toBe('음식 · 화개면');
  });

  it('실내일 때만 실내를 붙이고, 야외라고 짐작하지 않는다', () => {
    expect(buildContentMeta({ ...base, indoor: true })).toBe('음식 · 화개면 · 실내');
    expect(buildContentMeta(base)).not.toContain('야외');
  });

  it('검색 결과처럼 지역이 섞이면 지역 이름을 앞에 붙인다', () => {
    expect(buildContentMeta(base, { showRegion: true })).toBe('하동 · 음식 · 화개면');
  });

  it('카테고리를 빼달라고 하면 뺀다', () => {
    expect(buildContentMeta({ ...base, category: 'festival' }, { showCategory: false })).toBe(
      '화개면',
    );
  });

  it('읍면을 못 읽으면 그 칸만 건너뛴다', () => {
    expect(buildContentMeta({ ...base, address: '' })).toBe('음식');
  });
});
