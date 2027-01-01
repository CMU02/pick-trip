import { describe, expect, it } from 'vitest';
import { keyboardLift } from './keyboardLift';

describe('keyboardLift', () => {
  it('창이 줄지 않았으면 키보드 높이만큼 올린다', () => {
    expect(keyboardLift({ keyboardHeight: 280, fullHeight: 700, height: 700 })).toBe(280);
  });
  it('시스템이 창을 줄였으면 모자란 만큼만 올린다', () => {
    expect(keyboardLift({ keyboardHeight: 280, fullHeight: 700, height: 420 })).toBe(0);
    expect(keyboardLift({ keyboardHeight: 280, fullHeight: 700, height: 600 })).toBe(180);
    expect(keyboardLift({ keyboardHeight: 280, fullHeight: 700, height: 400 })).toBe(0);
  });
  it('키보드가 없거나 아직 재지 못했으면 올리지 않거나 그대로 올린다', () => {
    expect(keyboardLift({ keyboardHeight: 0, fullHeight: 700, height: 700 })).toBe(0);
    expect(keyboardLift({ keyboardHeight: 280, fullHeight: 0, height: 0 })).toBe(280);
  });
});
