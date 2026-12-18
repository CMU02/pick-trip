import { LinearGradient } from 'expo-linear-gradient';
import { useEffect } from 'react';
import { type LayoutChangeEvent, StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

interface SkeletonBoxProps {
  width: number | `${number}%`;
  height: number;
  radius?: number;
}

// 담이 부품 시안의 "불러오는 중" 색. 바탕 위로 밝은 빛이 왼쪽에서 오른쪽으로 지나간다.
const BASE = '#ECECEC';
const SHINE = '#F4F4F4';
const SHINE_COLORS = [BASE, SHINE, BASE] as const;
const SWEEP_MS = 1200;

// 담이 부품용 스켈레톤. components/atoms/SkeletonBox(투명도 깜빡임)와 달리 빛이 훑고 지나간다.
// 동작 줄이기가 켜져 있으면 애니메이션 없이 바탕색만 그린다.
export function SkeletonBox({ width, height, radius = 8 }: SkeletonBoxProps) {
  const reduceMotion = useReducedMotion();
  const progress = useSharedValue(0);
  // 퍼센트 너비도 받으므로 실제 픽셀 너비는 그려진 뒤에 잰다.
  const boxWidth = useSharedValue(0);

  useEffect(() => {
    if (reduceMotion) return;
    progress.value = 0;
    progress.value = withRepeat(
      withTiming(1, { duration: SWEEP_MS, easing: Easing.inOut(Easing.ease) }),
      -1,
      false,
    );
    return () => cancelAnimation(progress);
  }, [reduceMotion, progress]);

  const shineStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: (progress.value * 2 - 1) * boxWidth.value }],
  }));

  const handleLayout = (event: LayoutChangeEvent) => {
    boxWidth.value = event.nativeEvent.layout.width;
  };

  return (
    <View
      onLayout={handleLayout}
      style={{
        width,
        height,
        borderRadius: radius,
        backgroundColor: BASE,
        overflow: 'hidden',
      }}
    >
      {reduceMotion ? null : (
        <Animated.View style={[StyleSheet.absoluteFill, shineStyle]}>
          <LinearGradient
            colors={SHINE_COLORS}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>
      )}
    </View>
  );
}
