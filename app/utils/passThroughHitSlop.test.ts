import { describe, expect, it } from 'vitest';
import { passThroughHitSlop } from './passThroughHitSlop';

describe('passThroughHitSlop', () => {
  // 화면 폭을 다 쓰는 대화와 옆 여백 안에 놓인 간단 정보
  it.each([402, 374])('폭 %i인 스크롤의 누름 영역이 뒤집히지 않고 창 밖에 있다', (width) => {
    const windowWidth = 402;
    const { left, right } = passThroughHitSlop(windowWidth);
    const x = -left;
    expect(width + left + right).toBe(width);
    expect(x).toBeGreaterThanOrEqual(windowWidth);
  });
});
