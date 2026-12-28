import { buildContentMeta, isSurelyIndoor } from './contentMeta';

const base = {
  regionId: 'hadong',
  category: 'food' as const,
  address: '경남 하동군 화개면 쌍계로 15',
  indoor: false,
};

describe('isSurelyIndoor', () => {
  it.each([
    ['문화시설', 14, true],
    ['음식점', 39, true],
    ['관광지(사찰·마을)', 12, false],
    ['축제', 15, false],
    ['레포츠', 28, false],
    ['종류를 모르는 곳', undefined, false],
  ])('서버가 실내로 추정한 %s', (_, contentTypeId, expected) => {
    expect(isSurelyIndoor({ indoor: true, contentTypeId })).toBe(expected);
  });

  it('서버가 실내가 아니라고 하면 종류와 상관없이 아니다', () => {
    expect(isSurelyIndoor({ indoor: false, contentTypeId: 14 })).toBe(false);
  });
});

describe('buildContentMeta', () => {
  it('카테고리와 읍면을 잇는다', () => {
    expect(buildContentMeta(base)).toBe('음식 · 화개면');
  });

  it('실내일 때만 실내를 붙이고, 야외라고 짐작하지 않는다', () => {
    expect(buildContentMeta({ ...base, contentTypeId: 39, indoor: true })).toBe(
      '음식 · 화개면 · 실내',
    );
    expect(buildContentMeta(base)).not.toContain('야외');
  });

  it('문화로 분류된 관광지에는 실내를 붙이지 않는다', () => {
    const temple = {
      regionId: 'yeongju',
      category: 'culture' as const,
      address: '경상북도 영주시 부석면 부석사로 345',
      contentTypeId: 12,
      indoor: true,
    };
    expect(buildContentMeta(temple)).toBe('문화 · 부석면');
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
