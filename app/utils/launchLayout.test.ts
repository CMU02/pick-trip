import { describe, expect, it, vi } from 'vitest';

// constants/layout이 react-native Platform을 읽는다(vitest는 node 환경).
// biome-ignore lint/style/useNamingConvention: react-native의 실제 이름(Platform.OS)을 그대로 흉내 낸다
vi.mock('react-native', () => ({ Platform: { OS: 'ios' } }));

import {
  curtainEdgeY,
  curtainUncoversTop,
  homeWordmarkRect,
  LAUNCH_CIRCLES,
  launchLayout,
  wordmarkDock,
} from './launchLayout';

describe('launchLayout', () => {
  it('390x844(시안 기준 화면)에서는 스플래시 시안 좌표 그대로 놓는다', () => {
    const l = launchLayout(390, 844);
    expect(l.scale).toBe(1);
    expect(l.cloud).toEqual({ left: 0, top: 250, width: 390, height: 300 });
    expect(l.word).toEqual({ left: 111, top: 344, width: 168, height: 168 * (102 / 350) });
    // 담이 얼굴(잘라낸 그림)은 520 상자 기준 (-65+79, 460+100) 자리
    expect(l.dami).toEqual({ left: 14, top: 560, width: 362, height: 319.67 });
    expect(l.shadow).toEqual({ left: -20, top: 230, width: 430, height: 350 });
  });

  it('담이는 화면 아래에 붙이고, 구름은 담이 위에 같은 간격으로 둔다(키가 큰 화면)', () => {
    const l = launchLayout(390, 932);
    expect(l.dami.top + l.dami.height).toBeCloseTo(932 - 284 + 319.67);
    expect(l.dami.top - l.cloud.top).toBeCloseTo(560 - 250);
  });

  it('키가 작은 화면은 전체를 줄여 구름이 위로 잘리지 않게 한다', () => {
    const l = launchLayout(375, 667);
    expect(l.scale).toBeLessThan(375 / 390);
    expect(l.cloud.top).toBeGreaterThan(0);
  });

  it('태블릿처럼 넓은 화면은 가운데에 모은다', () => {
    const l = launchLayout(834, 1194);
    const center = l.cloud.left + l.cloud.width / 2;
    expect(center).toBeCloseTo(834 / 2);
  });

  it('구름 원 6개와 생각 방울 2개를 구름 상자 기준 좌표로 준다', () => {
    expect(LAUNCH_CIRCLES.cloud).toHaveLength(6);
    expect(LAUNCH_CIRCLES.dots).toEqual([
      { x: 262, y: 244, r: 14 },
      { x: 286, y: 280, r: 8 },
    ]);
  });
});

describe('homeWordmarkRect', () => {
  it('홈 머리 막대(높이 64) 가운데, 왼쪽 여백 14에 117x34로 놓인다', () => {
    expect(homeWordmarkRect(47)).toEqual({ left: 14, top: 47 + 15, width: 117, height: 34 });
    expect(homeWordmarkRect(0)).toEqual({ left: 14, top: 15, width: 117, height: 34 });
  });
});

describe('wordmarkDock', () => {
  it('가운데 기준 확대·이동으로 스플래시 워드마크를 홈 로고 자리와 겹친다', () => {
    const from = { left: 111, top: 344, width: 168, height: 49 };
    const to = { left: 14, top: 62, width: 117, height: 34 };
    const d = wordmarkDock(from, to);
    expect(d.scale).toBeCloseTo(117 / 168);
    // 옮긴 뒤 가운데 = 목표 가운데
    expect(from.left + from.width / 2 + d.translateX).toBeCloseTo(to.left + to.width / 2);
    expect(from.top + from.height / 2 + d.translateY).toBeCloseTo(to.top + to.height / 2);
  });
});

describe('wordmarkDock 경계', () => {
  it('크기가 0인 순간(첫 측정 전)에도 NaN·Infinity가 나오지 않는다', () => {
    const d = wordmarkDock(
      { left: 0, top: 0, width: 0, height: 0 },
      { left: 14, top: 15, width: 117, height: 34 },
    );
    expect(d.scale).toBe(1);
    expect(Number.isFinite(d.translateX)).toBe(true);
  });
});

describe('launchLayout 경계', () => {
  it('크기가 0이면 배율 0으로 모두 0 크기다(NaN 없음)', () => {
    const l = launchLayout(0, 0);
    expect(l.scale).toBe(0);
    expect(Number.isNaN(l.word.top)).toBe(false);
  });
});

describe('curtainEdgeY', () => {
  it('걷히기 전에는 둥근 가장자리가 화면 아래 밖에 있다', () => {
    expect(curtainEdgeY(14, 0, 390, 844)).toBeGreaterThan(844);
    expect(curtainEdgeY(195, 0, 390, 844)).toBeCloseTo(844 + 195);
  });

  it('가운데가 가장 낮고 가장자리로 갈수록 높다(아래로 볼록한 반원)', () => {
    expect(curtainEdgeY(14, 0.5, 390, 844)).toBeLessThan(curtainEdgeY(195, 0.5, 390, 844));
  });

  it('다 걷히면 화면 위로 사라진다', () => {
    expect(curtainEdgeY(195, 1, 390, 844)).toBeLessThanOrEqual(0);
  });
});

describe('curtainUncoversTop', () => {
  it('바탕 양 끝 가장자리가 상태 바 아래(위 인셋)를 지나는 진행도를 준다', () => {
    const p = curtainUncoversTop(390, 844, 47);
    // 그 진행도에서 왼쪽 끝 가장자리가 정확히 위 인셋 높이에 있다
    expect(curtainEdgeY(0, p, 390, 844)).toBeCloseTo(47);
    expect(p).toBeGreaterThan(0);
    expect(p).toBeLessThan(1);
  });

  it('크기가 0이면 1(다 걷힌 뒤)로 둔다', () => {
    expect(curtainUncoversTop(0, 0, 47)).toBe(1);
  });
});
