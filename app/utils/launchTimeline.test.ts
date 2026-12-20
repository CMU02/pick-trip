import { describe, expect, it, vi } from 'vitest';

// constants/layout이 react-native Platform을 읽는다(vitest는 node 환경).
// biome-ignore lint/style/useNamingConvention: react-native의 실제 이름(Platform.OS)을 그대로 흉내 낸다
vi.mock('react-native', () => ({ Platform: { OS: 'ios' } }));

import { HOME_WORDMARK_HEIGHT } from '../constants/layout';
import { curtainEdgeY, homeWordmarkRect } from './launchLayout';
import {
  LAUNCH_EASE,
  LAUNCH_EXIT,
  LAUNCH_EXIT_MS,
  LAUNCH_INTRO,
  LAUNCH_INTRO_MS,
  stepProgress,
} from './launchTimeline';

// CSS cubic-bezier와 같은 곡선(Reanimated Easing.bezierFn이 쓰는 것). x에 대한 y를 이분 탐색으로 구한다.
function cubicBezier([x1, y1, x2, y2]: readonly [number, number, number, number]) {
  const at = (t: number, a: number, b: number) =>
    3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
  return (x: number) => {
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 50; i++) {
      const mid = (lo + hi) / 2;
      if (at(mid, x1, x2) < x) lo = mid;
      else hi = mid;
    }
    return at((lo + hi) / 2, y1, y2);
  };
}

describe('stepProgress', () => {
  it('시작 전 0, 끝난 뒤 1, 그 사이는 비율', () => {
    const step = { start: 100, duration: 200 };
    expect(stepProgress(50, step)).toBe(0);
    expect(stepProgress(200, step)).toBe(0.5);
    expect(stepProgress(400, step)).toBe(1);
  });
});

describe('시작 애니메이션 시간표', () => {
  it('들어오는 동작은 모두 머무는 시점(2150ms) 안에 끝난다', () => {
    for (const step of Object.values(LAUNCH_INTRO).flat()) {
      expect(step.start + step.duration).toBeLessThanOrEqual(LAUNCH_INTRO_MS);
    }
  });

  it('나가는 동작은 모두 걷어 내는 시점 안에 끝나고, 전체가 3초(예전 최소 스플래시 시간) 안이다', () => {
    for (const step of Object.values(LAUNCH_EXIT)) {
      expect(step.start + step.duration).toBeLessThanOrEqual(LAUNCH_EXIT_MS);
    }
    expect(LAUNCH_INTRO_MS + LAUNCH_EXIT_MS).toBeLessThanOrEqual(3000);
  });

  it('구름 원은 차례로 부푼다', () => {
    const starts = LAUNCH_INTRO.puffs.map((p) => p.start);
    expect(starts).toEqual([...starts].sort((a, b) => a - b));
    expect(LAUNCH_INTRO.puffs).toHaveLength(6);
  });

  it('작은 생각 방울(담이 쪽)이 먼저, 큰 방울이 다음, 그 뒤에 구름이 뜬다', () => {
    const [big, small] = LAUNCH_INTRO.dots;
    expect(small.start).toBeLessThan(big.start);
    expect(big.start).toBeLessThan(LAUNCH_INTRO.puffs[0].start);
  });

  it.each([
    [390, 844, 47],
    [375, 667, 20],
    [430, 932, 59],
    [834, 1194, 24],
  ])(
    '%ix%i(위 인셋 %i): 걷히는 바탕이 홈 로고를 드러내기 전에 워드마크가 그 자리에 닿는다',
    (w, h, inset) => {
      // 바탕 아래 가장자리는 둥글어서 로고 왼쪽 끝(가장 높은 곳)이 먼저 로고 아래쪽을 지난다.
      const logo = homeWordmarkRect(inset);
      const logoBottom = logo.top + HOME_WORDMARK_HEIGHT;
      const ease = cubicBezier(LAUNCH_EASE.exit);
      let revealAt = Number.POSITIVE_INFINITY;
      for (let t = 0; t <= LAUNCH_EXIT_MS; t++) {
        const p = ease(stepProgress(t, LAUNCH_EXIT.curtain));
        if (curtainEdgeY(logo.left, p, w, h) <= logoBottom) {
          revealAt = t;
          break;
        }
      }
      const dockEnd = LAUNCH_EXIT.word.start + LAUNCH_EXIT.word.duration;
      expect(dockEnd).toBeLessThan(revealAt);
    },
  );
});
