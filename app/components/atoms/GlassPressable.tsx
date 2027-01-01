import type { ReactNode } from 'react';
import {
  type AccessibilityRole,
  type AccessibilityState,
  type Insets,
  Pressable,
  type StyleProp,
  TouchableOpacity,
  type ViewStyle,
} from 'react-native';
import { NativeGlassView } from '../../services/liquidGlass';
import { GlassSurface, type GlassSurfaceProps, radiusStyle } from './GlassSurface';

export interface GlassPressableProps
  extends Pick<
    GlassSurfaceProps,
    'radius' | 'glassStyle' | 'tint' | 'style' | 'shadowStyle' | 'outline' | 'fallbackStyle'
  > {
  // flex·margin·min/max width처럼 바깥 배치. 유리일 때는 Pressable에, 대체 모양에서는 같은 한 뷰에 들어간다.
  outerStyle?: StyleProp<ViewStyle>;
  // 대체 모양에서 지금 버튼이 쓰던 activeOpacity를 그대로 넘긴다.
  fallbackActiveOpacity: number;
  onPress?: () => void;
  onLongPress?: () => void;
  disabled?: boolean;
  hitSlop?: number | Insets;
  accessibilityRole?: AccessibilityRole;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  accessibilityState?: AccessibilityState;
  testID?: string;
  children?: ReactNode;
}

// 누를 수 있는 유리 표면. 유리일 때는 투명도를 바꾸지 않고(유리가 사라진다) GlassView의
// isInteractive로 누름을 보여 준다. 대체 모양은 지금 버튼과 같은 TouchableOpacity 한 개다.
// Pressable을 바깥에 둔다. iPhone 16 Pro(iOS 27)에서 두 순서를 모두 시험했을 때 눌림 반응과
// onPress(꾹 누르기, 빠른 연타 10번)가 같았고, 이 순서는 자식 배치에 absoluteFill이 필요 없다.
export function GlassPressable({
  radius,
  glassStyle,
  tint,
  style,
  shadowStyle,
  outline,
  fallbackStyle,
  outerStyle,
  fallbackActiveOpacity,
  children,
  ...pressProps
}: GlassPressableProps) {
  if (!NativeGlassView) {
    return (
      <TouchableOpacity
        {...pressProps}
        activeOpacity={fallbackActiveOpacity}
        style={[outerStyle, style, radiusStyle(radius), fallbackStyle]}
      >
        {children}
      </TouchableOpacity>
    );
  }

  // 막힌 버튼은 누름에 반응하지 않는다. 유리는 뜬 뒤에 interactive를 바꾸지 않으므로 바꿔 끼운다.
  const interactive = !pressProps.disabled;
  return (
    <Pressable {...pressProps} style={outerStyle}>
      <GlassSurface
        key={interactive ? 'interactive' : 'still'}
        radius={radius}
        glassStyle={glassStyle}
        tint={tint}
        interactive={interactive}
        style={style}
        shadowStyle={shadowStyle}
        outline={outline}
        fallbackStyle={fallbackStyle}
      >
        {children}
      </GlassSurface>
    </Pressable>
  );
}
