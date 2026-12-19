import { requireOptionalNativeModule } from 'expo';
import type { GlassViewProps } from 'expo-glass-effect';
import type { ComponentType } from 'react';
import { Platform } from 'react-native';
import { resolveLiquidGlass } from '../utils/resolveLiquidGlass';

// expo-glass-effect는 불러오는 순간 requireNativeView('ExpoGlassEffect', ...)를 부른다. 이 모듈이 없는
// 옛 스토어 바이너리가 OTA로 이 JS를 받으면 정적 import만으로 앱이 시작하자마자 죽는다. 그래서 값으로는
// 어디서도 import하지 않고, 네이티브 모듈이 있는지 확인한 뒤에만 여기서 require한다.
const NATIVE_MODULE_NAME = 'ExpoGlassEffect';

type GlassEffectModule = typeof import('expo-glass-effect');

function loadGlassEffect(): GlassEffectModule | null {
  if (Platform.OS !== 'ios') return null;
  if (requireOptionalNativeModule(NATIVE_MODULE_NAME) == null) return null;
  try {
    return require('expo-glass-effect') as GlassEffectModule;
  } catch {
    return null;
  }
}

const glassEffect = loadGlassEffect();

export const LIQUID_GLASS: boolean = resolveLiquidGlass({
  os: Platform.OS,
  hasNativeModule: glassEffect != null,
  isLiquidGlassAvailable: () => glassEffect?.isLiquidGlassAvailable() ?? false,
  isGlassEffectAPIAvailable: () => glassEffect?.isGlassEffectAPIAvailable() ?? false,
  isDev: __DEV__,
  forceFlat: process.env.EXPO_PUBLIC_FORCE_FLAT_GLASS === '1',
});

export const NativeGlassView: ComponentType<GlassViewProps> | null =
  LIQUID_GLASS && glassEffect ? glassEffect.GlassView : null;
