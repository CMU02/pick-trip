import { describe, expect, it } from 'vitest';
import { isCompactAuthScreen } from './authLayout';

const base = { os: 'ios', fontScale: 1, hasGuestButton: false };

describe('isCompactAuthScreen', () => {
  it.each([
    ['아이폰 SE(3세대)', 667 - 20, 1, true],
    ['아이폰 13 mini', 812 - 50 - 34, 1, false],
    ['아이폰 17', 874 - 62 - 34, 1, false],
    ['아이폰 17, 글꼴 1.3배', 874 - 62 - 34, 1.3, false],
    ['아이폰 13 mini, 글꼴 1.5배', 812 - 50 - 34, 1.5, true],
  ])('%s', (_name, usableHeight, fontScale, expected) => {
    expect(isCompactAuthScreen({ ...base, usableHeight, fontScale })).toBe(expected);
  });

  it('안드로이드는 짧은 화면이어도 지금 여백을 지킨다', () => {
    expect(isCompactAuthScreen({ ...base, os: 'android', usableHeight: 560 })).toBe(false);
  });

  it('먼저 둘러보기가 있으면 그만큼 더 높아야 한다', () => {
    const usableHeight = 690;
    expect(isCompactAuthScreen({ ...base, usableHeight })).toBe(false);
    expect(isCompactAuthScreen({ ...base, usableHeight, hasGuestButton: true })).toBe(true);
  });
});
