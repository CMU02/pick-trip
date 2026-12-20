import { describe, expect, it } from 'vitest';
import {
  GLASS_CTA_SHADOW,
  GLASS_FADE_COLORS,
  GLASS_FADE_LOCATIONS,
  GLASS_STRONG_TINT,
} from './glass';

describe('유리 공통 값', () => {
  it('아래쪽 그라데이션은 색과 위치 수가 같고, 위치가 0에서 1까지 커진다', () => {
    expect(GLASS_FADE_COLORS).toHaveLength(GLASS_FADE_LOCATIONS.length);
    expect(GLASS_FADE_LOCATIONS[0]).toBe(0);
    expect(GLASS_FADE_LOCATIONS[GLASS_FADE_LOCATIONS.length - 1]).toBe(1);
    for (let i = 1; i < GLASS_FADE_LOCATIONS.length; i += 1) {
      expect(GLASS_FADE_LOCATIONS[i]).toBeGreaterThan(GLASS_FADE_LOCATIONS[i - 1]);
    }
  });

  it('아래쪽 그라데이션은 투명에서 시작해 거의 불투명한 흰색으로 끝난다', () => {
    expect(GLASS_FADE_COLORS[0]).toBe('rgba(255,255,255,0)');
    expect(GLASS_FADE_COLORS[GLASS_FADE_COLORS.length - 1]).toBe('rgba(255,255,255,0.92)');
  });

  it('진한 흰 틴트와 주 버튼 그림자는 시안 값이다', () => {
    expect(GLASS_STRONG_TINT).toBe('rgba(255,255,255,0.58)');
    expect(GLASS_CTA_SHADOW).toEqual({
      shadowColor: '#DA4339',
      shadowOpacity: 0.28,
      shadowRadius: 10,
      shadowOffset: { width: 0, height: 8 },
    });
  });
});
