import { describe, expect, it } from 'vitest';
import {
  LAUNCH_EXIT,
  LAUNCH_EXIT_MS,
  LAUNCH_INTRO,
  LAUNCH_INTRO_MS,
  stepProgress,
} from './launchTimeline';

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

  it('워드마크가 홈 로고 자리에 닿은 뒤에 바탕이 다 걷힌다(홈 로고와 겹쳐 두 개로 보이지 않게)', () => {
    const dockEnd = LAUNCH_EXIT.word.start + LAUNCH_EXIT.word.duration;
    const curtainEnd = LAUNCH_EXIT.curtain.start + LAUNCH_EXIT.curtain.duration;
    expect(dockEnd).toBeLessThanOrEqual(curtainEnd);
  });
});
