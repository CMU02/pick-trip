import { describe, expect, it } from 'vitest';
import { applyContentImageOverride } from './contentImageOverrides';

describe('applyContentImageOverride', () => {
  // 덮어쓴 사진은 https, 서버(TourAPI)는 같은 사진을 http로 준다. 스킴만 다르면 같은 사진이다.
  it('서버가 http로 준 같은 사진은 상세 사진 목록에서 한 번만 남긴다', () => {
    const result = applyContentImageOverride({
      id: '2870730',
      name: '브릿지130',
      imageUrl: null,
      images: [
        'http://tong.visitkorea.or.kr/cms/resource/15/2870715_image2_1.jpg',
        'http://tong.visitkorea.or.kr/other.jpg',
      ],
    });
    expect(result.images).toEqual([
      'https://tong.visitkorea.or.kr/cms/resource/15/2870715_image2_1.jpg',
      'http://tong.visitkorea.or.kr/other.jpg',
    ]);
  });
});
