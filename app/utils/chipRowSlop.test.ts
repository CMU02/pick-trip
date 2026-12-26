import { describe, expect, it } from 'vitest';
import { chipRowSlop } from './chipRowSlop';

describe('chipRowSlop', () => {
  it('한 줄이면 44px까지 넓히고, 두 줄부터는 줄 사이 6px을 넘지 않는다', () => {
    expect(chipRowSlop(0)).toBe(6);
    expect(chipRowSlop(32)).toBe(6);
    expect(chipRowSlop(69.7)).toBe(3);
    expect(chipRowSlop(70)).toBe(3);
    expect(chipRowSlop(108)).toBe(3);
  });
});
