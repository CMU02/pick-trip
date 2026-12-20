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

// TouchableOpacity에만 있고 Pressable은 다르게 부르거나 받지 않는 props는 막는다.
// Android에서 조용히 무시되지 않게 하려는 것이다. style도 Animated 값 없이 일반 View 스타일만 받는다
// (Android의 Pressable은 Animated.View가 아니다).
type FeedbackPressableProps = Omit<
  ComponentProps<typeof TouchableOpacity>,
  'style' | 'delayPressIn' | 'delayPressOut' | 'rejectResponderTermination' | 'touchSoundDisabled'
> & { style?: StyleProp<ViewStyle> };

// 눌림 반응을 플랫폼 방식대로 그리는 버튼 바탕.
// iOS는 지금처럼 흐려지고(TouchableOpacity), Android는 Material 물결을 그린다.
// 물결은 바탕 위(foreground)에 그려야 불투명한 버튼 바탕에 가리지 않고,
// overflow: hidden이 둥근 모서리 밖으로 번지지 않게 자른다(호출부 style이 뒤에 와서 덮어쓸 수 있다).
const ANDROID_RIPPLE = { color: COLORS.pressOverlay, foreground: true };
const ANDROID_CLIP: ViewStyle = { overflow: 'hidden' };

export function FeedbackPressable({ activeOpacity, style, ...rest }: FeedbackPressableProps) {
  if (Platform.OS === 'android') {
    return (
      <Pressable
        {...(rest as PressableProps)}
        style={[ANDROID_CLIP, style]}
        android_ripple={ANDROID_RIPPLE}
      />
    );
  }
  return <TouchableOpacity activeOpacity={activeOpacity} style={style} {...rest} />;
}
