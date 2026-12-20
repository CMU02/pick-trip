import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Image, Platform, StyleSheet, useWindowDimensions } from 'react-native';
import Animated, {
  Easing,
  type SharedValue,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getLaunchPhase, subscribeLaunchPhase } from '../../services/launchState';
import { hideNativeSplash } from '../../services/nativeSplash';
import {
  homeWordmarkRect,
  LAUNCH_CIRCLES,
  type LaunchLayout,
  launchLayout,
  wordmarkDock,
} from '../../utils/launchLayout';
import {
  LAUNCH_EXIT,
  LAUNCH_EXIT_MS,
  LAUNCH_INTRO,
  LAUNCH_INTRO_MS,
  type LaunchStep,
  stepProgress,
} from '../../utils/launchTimeline';

// 앱을 켤 때 보이는 시작 애니메이션(시안 A "생각이 떠오르는 담이").
// 코랄 바탕에서 담이가 올라오고, 생각 방울 다음에 구름이 부풀며 PickTrip이 써진다. 앱 준비가 끝나면
// 워드마크가 홈 머리 로고 자리로 들어가고, 담이는 내려가며, 바탕이 위로 걷혀 이미 그려진 홈이 드러난다.
//
// 내비게이션 위에 덮는 오버레이다. 앱 안 스플래시(Auth)는 아래에서 로그인·바구니 복원을 하고 홈으로
// 넘어가며, 그 사실은 services/launchState로 전해진다. 딥 링크로 열리면 바로 사라진다.

const DAMI = require('../../assets/launch/dami.png');
const CLOUD_SHADOW = require('../../assets/launch/cloud-shadow.png');
const WORDMARK = require('../../assets/brand/wordmark.png');
const IMAGE_COUNT = 3;

// 네이티브 스플래시와 같은 바탕. iOS 실행 화면(assets/launch/splash-ios.png)은 이 그라데이션이고,
// Android 시스템 스플래시는 마지막 색 단색이라(app.json) Android에서는 단색에서 그라데이션으로 스며든다.
const GRADIENT_COLORS = ['#FFB38A', '#EC6A4C', '#DA4339'] as const;
const GRADIENT_LOCATIONS = [0, 0.58, 1] as const;
const BASE_COLOR = '#DA4339';
const FADE_GRADIENT_IN = Platform.OS === 'android';

// 그림을 못 불러와도 이 시간이 지나면 시작한다.
const IMAGE_WAIT_MS = 600;
// 동작 줄이기: 움직임 없이 마지막 장면을 보여 주다가 이 시간 동안 사라진다.
const REDUCED_FADE_MS = 250;

const OVERSHOOT = Easing.bezierFn(0.34, 1.56, 0.64, 1);
const SMOOTH = Easing.bezierFn(0.4, 0, 0.2, 1);
const EXIT = Easing.bezierFn(0.7, 0, 0.2, 1);
const SINK = Easing.bezierFn(0.5, 0, 0.8, 0.4);

type Stage = 'loading' | 'intro' | 'exit' | 'gone';

function eased(t: number, step: LaunchStep, ease: (x: number) => number): number {
  'worklet';
  return ease(stepProgress(t, step));
}

interface CircleProps {
  x: number;
  y: number;
  r: number;
  s: number;
  step: LaunchStep;
  clock: SharedValue<number>;
}

// 구름 상자 안의 흰 원 하나. 정해진 때에 0에서 살짝 넘치게 커진다.
function Puff({ x, y, r, s, step, clock }: CircleProps) {
  const style = useAnimatedStyle(() => {
    const p = stepProgress(clock.value, step);
    return { opacity: Math.min(1, p * 2), transform: [{ scale: OVERSHOOT(p) }] };
  });
  return (
    <Animated.View
      style={[
        styles.puff,
        {
          left: (x - r) * s,
          top: (y - r) * s,
          width: 2 * r * s,
          height: 2 * r * s,
          borderRadius: r * s,
        },
        style,
      ]}
    />
  );
}

function useLayout(): { layout: LaunchLayout; width: number; height: number } {
  const { width, height } = useWindowDimensions();
  return { layout: launchLayout(width, height), width, height };
}

export function LaunchOverlay() {
  const phase = useSyncExternalStore(subscribeLaunchPhase, getLaunchPhase);
  const reduceMotion = useReducedMotion();
  const insets = useSafeAreaInsets();
  const { layout, width, height } = useLayout();
  const [stage, setStage] = useState<Stage>('loading');
  const [introDone, setIntroDone] = useState(false);
  const loaded = useRef(0);

  // 들어오는 시계(0 → LAUNCH_INTRO_MS)와 나가는 시계(0 → LAUNCH_EXIT_MS). 모든 동작은 이 두 값에서 계산한다.
  const clock = useSharedValue(0);
  const exitClock = useSharedValue(0);

  const startIntro = () => setStage((prev) => (prev === 'loading' ? 'intro' : prev));
  const onImageLoaded = () => {
    loaded.current += 1;
    if (loaded.current >= IMAGE_COUNT) startIntro();
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: 마운트 때 한 번만 대비책 타이머를 건다
  useEffect(() => {
    const timer = setTimeout(startIntro, IMAGE_WAIT_MS);
    return () => clearTimeout(timer);
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: 시계(shared value)는 의존성이 아니다
  useEffect(() => {
    if (stage !== 'intro') return;
    if (reduceMotion) {
      clock.value = LAUNCH_INTRO_MS;
      setIntroDone(true);
      return;
    }
    clock.value = withTiming(LAUNCH_INTRO_MS, { duration: LAUNCH_INTRO_MS, easing: Easing.linear });
    const timer = setTimeout(() => setIntroDone(true), LAUNCH_INTRO_MS);
    return () => clearTimeout(timer);
  }, [stage]);

  // 들어오는 동작이 끝났고 홈이 그려졌으면 걷어 낸다.
  // biome-ignore lint/correctness/useExhaustiveDependencies: 시계(shared value)는 의존성이 아니다
  useEffect(() => {
    if (stage !== 'intro' || !introDone || phase !== 'ready') return;
    setStage('exit');
    const duration = reduceMotion ? REDUCED_FADE_MS : LAUNCH_EXIT_MS;
    exitClock.value = withTiming(duration, { duration, easing: Easing.linear });
    const timer = setTimeout(() => setStage('gone'), duration);
    return () => clearTimeout(timer);
  }, [stage, introDone, phase]);

  const damiHidden = layout.dami.height + 40;
  const dock = wordmarkDock(layout.word, homeWordmarkRect(insets.top));
  // 구름은 워드마크가 들어가는 쪽으로 줄며 사라진다.
  const cloudCenterX = layout.cloud.left + layout.cloud.width / 2;
  const cloudCenterY = layout.cloud.top + layout.cloud.height / 2;
  const target = homeWordmarkRect(insets.top);
  const cloudDx = target.left + target.width / 2 - cloudCenterX;
  const cloudDy = target.top + target.height / 2 - cloudCenterY;
  const reduce = reduceMotion;
  // 바탕 아래 가장자리를 반원으로 둥글게 해 걷힐 때 둥근 끝이 보이게 한다. 둥근 부분은 처음에 화면 밖에 있다.
  const curve = width / 2;

  const rootStyle = useAnimatedStyle(() => ({
    opacity: reduce ? 1 - Math.min(1, exitClock.value / REDUCED_FADE_MS) : 1,
  }));
  const curtainStyle = useAnimatedStyle(() => {
    const p = reduce ? 0 : eased(exitClock.value, LAUNCH_EXIT.curtain, EXIT);
    return { transform: [{ translateY: -(height + curve) * p }] };
  });
  const gradientStyle = useAnimatedStyle(() => ({
    opacity: FADE_GRADIENT_IN ? stepProgress(clock.value, LAUNCH_INTRO.gradient) : 1,
  }));
  const damiStyle = useAnimatedStyle(() => {
    const t = clock.value;
    const rise = eased(t, LAUNCH_INTRO.dami, OVERSHOOT);
    const bob = Math.sin(Math.PI * stepProgress(t, LAUNCH_INTRO.bob)) * 10 * layout.scale;
    const sink = reduce ? 0 : eased(exitClock.value, LAUNCH_EXIT.dami, SINK);
    return { transform: [{ translateY: damiHidden * (1 - rise) - bob + damiHidden * sink }] };
  });
  const shadowStyle = useAnimatedStyle(() => ({
    opacity: stepProgress(clock.value, LAUNCH_INTRO.shadow),
  }));
  const cloudStyle = useAnimatedStyle(() => {
    const p = reduce ? 0 : eased(exitClock.value, LAUNCH_EXIT.cloud, EXIT);
    return {
      opacity: 1 - p,
      transform: [
        { translateX: cloudDx * p },
        { translateY: cloudDy * p },
        { scale: 1 - 0.75 * p },
      ],
    };
  });
  const wordClipStyle = useAnimatedStyle(() => ({
    width: layout.word.width * eased(clock.value, LAUNCH_INTRO.word, SMOOTH),
  }));
  const wordStyle = useAnimatedStyle(() => {
    const p = reduce ? 0 : eased(exitClock.value, LAUNCH_EXIT.word, EXIT);
    return {
      transform: [
        { translateX: dock.translateX * p },
        { translateY: dock.translateY * p },
        { scale: 1 + (dock.scale - 1) * p },
      ],
    };
  });

  if (phase === 'skip' || stage === 'gone') return null;

  const s = layout.scale;
  const [bigDot, smallDot] = LAUNCH_CIRCLES.dots;

  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, rootStyle]}
      pointerEvents={stage === 'exit' ? 'none' : 'auto'}
      onLayout={hideNativeSplash}
      accessible
      accessibilityRole="image"
      accessibilityLabel="PickTrip, 불러오는 중"
      accessibilityState={{ busy: true }}
      accessibilityViewIsModal
    >
      <Animated.View
        style={[
          styles.curtain,
          { height: height + curve, borderBottomLeftRadius: curve, borderBottomRightRadius: curve },
          curtainStyle,
        ]}
      >
        <Animated.View style={[{ height }, gradientStyle]}>
          <LinearGradient
            colors={GRADIENT_COLORS}
            locations={GRADIENT_LOCATIONS}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>
      </Animated.View>

      <Animated.View style={[styles.abs, layout.cloud, cloudStyle]}>
        <Animated.Image
          source={CLOUD_SHADOW}
          onLoadEnd={onImageLoaded}
          fadeDuration={0}
          style={[
            styles.abs,
            {
              left: layout.shadow.left - layout.cloud.left,
              top: layout.shadow.top - layout.cloud.top,
              width: layout.shadow.width,
              height: layout.shadow.height,
            },
            shadowStyle,
          ]}
        />
        <Puff {...smallDot} s={s} step={LAUNCH_INTRO.dots[1]} clock={clock} />
        <Puff {...bigDot} s={s} step={LAUNCH_INTRO.dots[0]} clock={clock} />
        {LAUNCH_CIRCLES.cloud.map((c, i) => (
          <Puff key={`${c.x}-${c.y}`} {...c} s={s} step={LAUNCH_INTRO.puffs[i]} clock={clock} />
        ))}
      </Animated.View>

      <Animated.Image
        source={DAMI}
        onLoadEnd={onImageLoaded}
        fadeDuration={0}
        style={[styles.abs, layout.dami, damiStyle]}
      />

      <Animated.View style={[styles.abs, layout.word, wordStyle]}>
        {/* 왼쪽부터 써지듯 드러나게 감싸는 상자의 폭을 늘린다. */}
        <Animated.View style={[styles.clip, wordClipStyle]}>
          <Image
            source={WORDMARK}
            onLoadEnd={onImageLoaded}
            fadeDuration={0}
            resizeMode="contain"
            style={{ width: layout.word.width, height: layout.word.height }}
          />
        </Animated.View>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  abs: { position: 'absolute' },
  curtain: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    overflow: 'hidden',
    backgroundColor: BASE_COLOR,
  },
  puff: { position: 'absolute', backgroundColor: '#FFFFFF' },
  clip: { height: '100%', overflow: 'hidden' },
});
