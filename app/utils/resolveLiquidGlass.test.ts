import { describe, expect, it, vi } from 'vitest';
import { resolveLiquidGlass } from './resolveLiquidGlass';

const yes = () => true;
const no = () => false;

const base = {
  os: 'ios',
  hasNativeModule: true,
  isLiquidGlassAvailable: yes,
  isGlassEffectAPIAvailable: yes,
  isDev: false,
  forceFlat: false,
};

describe('resolveLiquidGlass', () => {
  it('iOS에서 모듈이 있고 두 확인이 참이면 유리를 쓴다', () => {
    expect(resolveLiquidGlass(base)).toBe(true);
  });

  it('네이티브 모듈이 없으면 쓰지 않는다', () => {
    const liquid = vi.fn(yes);
    const api = vi.fn(yes);
    expect(
      resolveLiquidGlass({
        ...base,
        hasNativeModule: false,
        isLiquidGlassAvailable: liquid,
        isGlassEffectAPIAvailable: api,
      }),
    ).toBe(false);
    // 모듈이 없는 바이너리에서 확인 함수를 부르면 그 자체로 크래시한다.
    expect(liquid).not.toHaveBeenCalled();
    expect(api).not.toHaveBeenCalled();
  });

  it('확인 함수 하나라도 거짓이면 쓰지 않는다', () => {
    expect(resolveLiquidGlass({ ...base, isLiquidGlassAvailable: no })).toBe(false);
    expect(resolveLiquidGlass({ ...base, isGlassEffectAPIAvailable: no })).toBe(false);
  });

  it('확인 함수가 예외를 던지면 쓰지 않는다', () => {
    const boom = () => {
      throw new Error('native missing');
    };
    expect(resolveLiquidGlass({ ...base, isLiquidGlassAvailable: boom })).toBe(false);
    expect(resolveLiquidGlass({ ...base, isGlassEffectAPIAvailable: boom })).toBe(false);
  });

  it('Android면 다른 값과 관계없이 쓰지 않는다', () => {
    expect(resolveLiquidGlass({ ...base, os: 'android' })).toBe(false);
  });

  it('개발 중 강제 끄기가 켜지면 쓰지 않는다', () => {
    expect(resolveLiquidGlass({ ...base, isDev: true, forceFlat: true })).toBe(false);
  });

  it('릴리스에서는 강제 끄기를 무시한다', () => {
    expect(resolveLiquidGlass({ ...base, isDev: false, forceFlat: true })).toBe(true);
  });
});
