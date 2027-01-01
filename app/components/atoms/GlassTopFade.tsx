import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet } from 'react-native';
import Animated, { type SharedValue, useAnimatedStyle, withTiming } from 'react-native-reanimated';

const COLORS_TOP = [
  'rgba(255,255,255,0.96)',
  'rgba(255,255,255,0.9)',
  'rgba(255,255,255,0)',
] as const;
const LOCATIONS_TOP = [0, 0.72, 1] as const;
const FADE_MS = 180;

interface GlassTopFadeProps {
  height: number;
  // 본문이 앱 바 밑으로 들어갔을 때만 보인다. 맨 위에서는 첫 내용을 덮지 않는다.
  visible: SharedValue<boolean>;
}

// 떠 있는 앱 바 뒤에 까는 흰 그라데이션. 본문이 앱 바 밑으로 지나갈 때 제목과 버튼이 묻히지 않게 한다.
// 동작 줄이기에서는 withTiming이 바로 끝나 움직임 없이 바뀐다.
export function GlassTopFade({ height, visible }: GlassTopFadeProps) {
  const fadeStyle = useAnimatedStyle(() => ({
    opacity: withTiming(visible.value ? 1 : 0, { duration: FADE_MS }),
  }));
  return (
    <Animated.View style={[styles.fade, { height }, fadeStyle]} pointerEvents="none">
      <LinearGradient
        colors={COLORS_TOP}
        locations={LOCATIONS_TOP}
        style={StyleSheet.absoluteFill}
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  fade: { position: 'absolute', top: 0, left: 0, right: 0 },
});
