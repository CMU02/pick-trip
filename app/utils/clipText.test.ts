import { describe, expect, it } from 'vitest';
import { clipText } from './clipText';

describe('clipText', () => {
  it('길이 안의 글은 그대로 둔다', () => {
    expect(clipText('하동', 5)).toBe('하동');
    expect(clipText('하동 여행', 5)).toBe('하동 여행');
    expect(clipText('하동 여행을', 5)).toBe('하동 여행');
  });

  it.each([
    ['이모지', 'ab😀', 3, 'ab'],
    ['가족 이모지', 'ab👨‍👩‍👧', 6, 'ab'],
    ['가족 이모지(이음표 뒤)', 'ab👨‍👩‍👧', 5, 'ab'],
    ['살색 이모지', 'ab👍🏽', 4, 'ab'],
    ['하트', 'ab❤️', 3, 'ab'],
    ['숫자 키', 'ab1️⃣', 4, 'ab'],
    ['국기', 'ab🇰🇷', 4, 'ab'],
    ['두 번째 국기', '🇰🇷🇯🇵', 6, '🇰🇷'],
    ['풀어 쓴 한글', `a${'한'.normalize('NFD')}`, 3, 'a'],
  ])('%s를 반으로 쪼개지 않는다', (_name, text, max, expected) => {
    expect(clipText(text, max)).toBe(expected);
  });

  it('바로 앞에서 끝난 이모지는 남긴다', () => {
    expect(clipText('👨‍👩‍👧ab', 8)).toBe('👨‍👩‍👧');
    expect(clipText('🇰🇷가', 4)).toBe('🇰🇷');
  });

  it('통째로 한 글자처럼 이어진 글이면 상한만 지킨다', () => {
    const joined = Array.from({ length: 10 }, () => '👩').join('‍');
    const clipped = clipText(joined, 5);
    expect(clipped.length).toBeGreaterThan(0);
    expect(clipped.length).toBeLessThanOrEqual(5);
    expect(clipped).not.toMatch(/[\uD800-\uDBFF]$/);
  });
});
