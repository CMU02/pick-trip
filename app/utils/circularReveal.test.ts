import { describe, expect, it, vi } from 'vitest';

// constants/layout이 import 시점에 react-native Platform을 읽는다(vitest는 node 환경).
// biome-ignore lint/style/useNamingConvention: react-native의 실제 이름(Platform.OS)을 그대로 흉내 낸다
vi.mock('react-native', () => ({ Platform: { OS: 'ios' } }));

import { revealMaxRadius, reverseDuration, toggleButtonCenter } from './circularReveal';

describe('toggleButtonCenter', () => {
  it('앱 바 맨 오른쪽 40px 원형 버튼의 중심을 준다', () => {
    expect(toggleButtonCenter(390, 47)).toEqual({ x: 356, y: 79 });
  });
});

describe('revealMaxRadius', () => {
  it('오른쪽 위 버튼이면 왼쪽 아래 모서리까지 덮는다', () => {
    expect(revealMaxRadius({ x: 356, y: 79 }, 390, 844)).toBe(Math.ceil(Math.hypot(356, 765)));
  });

  it('가운데면 네 모서리까지 같은 거리', () => {
    expect(revealMaxRadius({ x: 50, y: 50 }, 100, 100)).toBe(Math.ceil(Math.hypot(50, 50)));
  });
});

describe('reverseDuration', () => {
  it('반쯤 열렸으면 절반 시간', () => expect(reverseDuration(0.5)).toBe(300));
  it('다 열렸으면 전체 시간', () => expect(reverseDuration(1)).toBe(600));
  it('범위를 넘거나 음수면 자른다', () => {
    expect(reverseDuration(1.5)).toBe(600);
    expect(reverseDuration(-0.2)).toBe(0);
  });
});
