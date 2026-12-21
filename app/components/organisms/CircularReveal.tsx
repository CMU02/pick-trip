import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { Dimensions, type LayoutChangeEvent, StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import {
  GLOW_PEAK,
  GLOW_RADIUS,
  REVEAL_DURATION_MS,
  REVEAL_EASING,
  revealMaxRadius,
  reverseDuration,
} from '../../utils/circularReveal';

export type RevealPhase = 'opening' | 'open' | 'closing';
type TransitionPhase = Exclude<RevealPhase, 'open'>;

interface CircularRevealProps {
  phase: RevealPhase;
  centerX: number;
  centerY: number;
  // 원 안쪽 화면의 바탕. 바깥은 투명해서 아래 화면(대시보드)이 보인다.
  backgroundColor: string;
  onTransitionEnd: (phase: TransitionPhase) => void;
  children: ReactNode;
}

// UI 스레드 완료 신호가 오지 않을 때(백그라운드 전환 등) JS 타이머로 마무리하기까지의 여유.
const CALLBACK_GRACE_MS = 150;
// 브랜드 코랄(#DA4339). 빛이 가장자리에서 회색으로 탁해지지 않게 끝도 투명한 코랄로 둔다.
const GLOW_STOPS = [
  { color: 'rgba(218, 67, 57, 0.6)', positions: ['0%'] },
  { color: 'rgba(218, 67, 57, 0.28)', positions: ['32%'] },
  { color: 'rgba(218, 67, 57, 0)', positions: ['68%'] },
];
const GLOW_EASING = Easing.inOut(Easing.ease);

// 화면을 원으로 펼치고 접는 창. mautils.com 테마 토글(View Transition)처럼 누른 버튼 중심에서
// 원이 퍼지며 안쪽 화면이 드러나고, 닫을 때는 그 점으로 줄어들며 아래 화면이 드러난다.
// 원은 overflow: hidden인 둥근 뷰이고, 안쪽 내용은 화면 크기 그대로 반대로 옮겨 제자리에 둔다.
// 다 열린 뒤에도 같은 두 뷰를 그대로 두고 크기만 화면 전체로 바꾼다 — 트리를 바꾸면 지도(WebView)가
// 다시 마운트된다.
export function CircularReveal({
  phase,
  centerX,
  centerY,
  backgroundColor,
  onTransitionEnd,
  children,
}: CircularRevealProps) {
  const reduceMotion = useReducedMotion();
  // 실제로 덮는 크기. 첫 측정 전에는 창 크기를 쓴다(Android는 창 크기가 시스템 막대를 뺄 수 있다).
  const [size, setSize] = useState(() => {
    const { width, height } = Dimensions.get('window');
    return { width, height };
  });

  const progress = useSharedValue(reduceMotion ? 1 : 0);
  const isOpen = useSharedValue(0);
  const glow = useSharedValue(0);
  const width = useSharedValue(size.width);
  const height = useSharedValue(size.height);
  const cx = useSharedValue(centerX);
  const cy = useSharedValue(centerY);
  const maxRadius = useSharedValue(
    revealMaxRadius({ x: centerX, y: centerY }, size.width, size.height),
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: shared value는 의존성이 아니다
  useEffect(() => {
    width.value = size.width;
    height.value = size.height;
    cx.value = centerX;
    cy.value = centerY;
    maxRadius.value = revealMaxRadius({ x: centerX, y: centerY }, size.width, size.height);
  }, [size, centerX, centerY]);

  // 부모가 매 렌더 새 함수를 넘겨도 애니메이션을 다시 시작하지 않도록 최신 콜백은 ref로 읽는다.
  const onEndRef = useRef(onTransitionEnd);
  onEndRef.current = onTransitionEnd;
  // 전환마다 번호를 매겨, 늦게 도착한 이전 전환의 완료 신호(UI 스레드·타이머)는 버린다.
  const transitionId = useRef(0);
  const finishedId = useRef(0);
  const finish = useCallback((id: number, ended: TransitionPhase) => {
    if (id !== transitionId.current || finishedId.current === id) return;
    finishedId.current = id;
    onEndRef.current(ended);
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: shared value·동작 줄이기는 전환을 다시 시작하지 않는다
  useEffect(() => {
    transitionId.current += 1;
    const id = transitionId.current;

    if (phase === 'open') {
      progress.value = 1;
      isOpen.value = 1;
      cancelAnimation(glow);
      glow.value = 0;
      return;
    }

    const target = phase === 'opening' ? 1 : 0;
    if (phase === 'closing' && isOpen.value === 1) {
      progress.value = 1;
      isOpen.value = 0;
    }
    cancelAnimation(progress);
    const duration = phase === 'opening' ? REVEAL_DURATION_MS : reverseDuration(progress.value);

    if (reduceMotion || duration === 0) {
      progress.value = target;
      cancelAnimation(glow);
      glow.value = 0;
      const timer = setTimeout(() => finish(id, phase), 0);
      return () => clearTimeout(timer);
    }

    progress.value = withTiming(
      target,
      { duration, easing: Easing.bezier(...REVEAL_EASING), reduceMotion: ReduceMotion.Never },
      (finished) => {
        if (finished) scheduleOnRN(finish, id, phase);
      },
    );
    glow.value = withSequence(
      withTiming(1, {
        duration: duration * GLOW_PEAK,
        easing: GLOW_EASING,
        reduceMotion: ReduceMotion.Never,
      }),
      withTiming(0, {
        duration: duration * (1 - GLOW_PEAK),
        easing: GLOW_EASING,
        reduceMotion: ReduceMotion.Never,
      }),
    );
    const timer = setTimeout(() => finish(id, phase), duration + CALLBACK_GRACE_MS);
    return () => clearTimeout(timer);
  }, [phase]);

  const maskStyle = useAnimatedStyle(() => {
    if (isOpen.value === 1) {
      return { left: 0, top: 0, width: width.value, height: height.value, borderRadius: 0 };
    }
    const r = progress.value * maxRadius.value;
    return { left: cx.value - r, top: cy.value - r, width: r * 2, height: r * 2, borderRadius: r };
  });
  const contentStyle = useAnimatedStyle(() => {
    if (isOpen.value === 1) return { left: 0, top: 0, width: width.value, height: height.value };
    const r = progress.value * maxRadius.value;
    return {
      left: r - cx.value,
      top: r - cy.value,
      width: width.value,
      height: height.value,
    };
  });
  const glowStyle = useAnimatedStyle(() => ({ opacity: glow.value }));

  const handleLayout = (event: LayoutChangeEvent) => {
    const { width: w, height: h } = event.nativeEvent.layout;
    if (w !== size.width || h !== size.height) setSize({ width: w, height: h });
  };

  const closing = phase === 'closing';

  return (
    <View style={StyleSheet.absoluteFill} onLayout={handleLayout} pointerEvents="box-none">
      <Animated.View style={[styles.mask, maskStyle]}>
        <Animated.View
          style={[styles.content, { backgroundColor }, contentStyle]}
          // 닫히는 동안에는 보이지 않게 될 화면을 스크린리더가 읽지 않게 한다.
          accessibilityElementsHidden={closing}
          importantForAccessibility={closing ? 'no-hide-descendants' : 'auto'}
        >
          {children}
        </Animated.View>
      </Animated.View>
      {!reduceMotion && (
        <Animated.View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            {
              backgroundImage: [
                {
                  type: 'radial-gradient',
                  shape: 'circle',
                  size: { x: GLOW_RADIUS, y: GLOW_RADIUS },
                  position: { left: centerX, top: centerY },
                  colorStops: GLOW_STOPS,
                },
              ],
            },
            glowStyle,
          ]}
        />
      )}
      {/* 원이 움직이는 동안에는 터치를 막는다(연타·핀 탭이 전환과 엇갈리지 않게). */}
      {phase !== 'open' && <View style={StyleSheet.absoluteFill} />}
    </View>
  );
}

const styles = StyleSheet.create({
  mask: { position: 'absolute', overflow: 'hidden' },
  content: { position: 'absolute' },
});
