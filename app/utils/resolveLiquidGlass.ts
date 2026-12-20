// iOS Liquid Glass를 쓸지 정하는 순수 함수. RN·expo를 import하지 않는다(vitest node에서 테스트).
// 런타임 값은 services/liquidGlass.ts가 모아서 넘긴다.
export interface LiquidGlassInput {
  os: string;
  // 바이너리에 ExpoGlassEffect 네이티브 모듈이 있는지. OTA로 옛 바이너리에 들어간 경우 false다.
  hasNativeModule: boolean;
  isLiquidGlassAvailable: () => boolean;
  isGlassEffectAPIAvailable: () => boolean;
  isDev: boolean;
  // 개발 중에 대체 모양을 보려고 유리를 끄는 스위치. 릴리스(isDev false)에서는 무시한다.
  forceFlat: boolean;
}

export function resolveLiquidGlass(input: LiquidGlassInput): boolean {
  if (input.os !== 'ios' || !input.hasNativeModule) return false;
  if (input.isDev && input.forceFlat) return false;
  try {
    return input.isLiquidGlassAvailable() && input.isGlassEffectAPIAvailable();
  } catch {
    return false;
  }
}
