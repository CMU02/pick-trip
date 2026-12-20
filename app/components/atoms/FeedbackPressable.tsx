import type { ComponentProps } from 'react';
import {
  Platform,
  Pressable,
  type PressableProps,
  type StyleProp,
  TouchableOpacity,
  type ViewStyle,
} from 'react-native';
import { COLORS } from '../../constants/colors';

type FeedbackPressableProps = ComponentProps<typeof TouchableOpacity>;

// 눌림 반응을 플랫폼 방식대로 그리는 버튼 바탕.
// iOS는 지금처럼 흐려지고(TouchableOpacity), Android는 Material 물결을 그린다.
// 물결은 바탕 위(foreground)에 그려야 불투명한 버튼 바탕에 가리지 않고,
// overflow: hidden이 둥근 모서리 밖으로 번지지 않게 자른다.
const ANDROID_RIPPLE = { color: COLORS.pressOverlay, foreground: true };

export function FeedbackPressable({ activeOpacity, style, ...rest }: FeedbackPressableProps) {
  if (Platform.OS === 'android') {
    return (
      <Pressable
        {...(rest as PressableProps)}
        // TouchableOpacity의 style은 Animated 값도 받는 타입이라 Pressable 쪽 타입으로 좁힌다.
        style={[style as StyleProp<ViewStyle>, { overflow: 'hidden' }]}
        android_ripple={ANDROID_RIPPLE}
      />
    );
  }
  return <TouchableOpacity activeOpacity={activeOpacity} style={style} {...rest} />;
}
