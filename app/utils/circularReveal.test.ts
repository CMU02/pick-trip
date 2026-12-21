import { describe, expect, it, vi } from 'vitest';

// constants/layout이 import 시점에 react-native Platform을 읽는다(vitest는 node 환경).
// biome-ignore lint/style/useNamingConvention: react-native의 실제 이름(Platform.OS)을 그대로 흉내 낸다
vi.mock('react-native', () => ({ Platform: { OS: 'ios' } }));

import {
  closeDuration,
  popSelfAction,
  revealMaxRadius,
  reverseDuration,
  toggleButtonCenter,
} from './circularReveal';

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

describe('closeDuration', () => {
  it('다 열린 상태에서 닫으면, 공유값을 읽지 않고 전체 시간(600ms)을 쓴다', () => {
    // JS 스레드가 아직 갱신 전 progress(0)를 읽어도 원이 멈추지 않고 줄어들어야 한다.
    expect(closeDuration(true, 0)).toBe(600);
  });

  it('여는 도중 닫으면 열린 만큼만 되돌아간다', () => {
    expect(closeDuration(false, 0.5)).toBe(300);
  });
});

describe('popSelfAction', () => {
  it('스택 key를 target으로 지정해, 위에 다른 화면이 있어도 지도 홈 자신만 뺀다', () => {
    // target이 없으면 StackRouter는 source를 무시하고 맨 위 화면을 pop한다.
    expect(popSelfAction('stack-1')).toEqual({
      type: 'POP',
      payload: { count: 1 },
      target: 'stack-1',
    });
  });
});
