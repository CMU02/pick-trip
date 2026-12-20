import { describe, expect, it } from 'vitest';
import { keyboardLayoutAnimation } from './keyboardAnimation';

describe('keyboardLayoutAnimation', () => {
  it('키보드가 올라오는 시간과 곡선을 그대로 써서 입력창이 키보드와 함께 움직이게 한다', () => {
    expect(keyboardLayoutAnimation(250, 'keyboard')).toEqual({
      duration: 250,
      update: { type: 'keyboard' },
    });
  });

  it('알 수 없는 곡선은 키보드 곡선으로 맞춘다', () => {
    expect(keyboardLayoutAnimation(250, 'unknown')).toEqual({
      duration: 250,
      update: { type: 'keyboard' },
    });
  });

  it('시간이 없는 이벤트(Android Did 이벤트)는 애니메이션하지 않는다', () => {
    expect(keyboardLayoutAnimation(0, 'keyboard')).toBeNull();
  });
});
