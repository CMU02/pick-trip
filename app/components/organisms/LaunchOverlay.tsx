import { LinearGradient } from 'expo-linear-gradient';
import { setStatusBarStyle } from 'expo-status-bar';
import {
  memo,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import {
  Dimensions,
  Image,
  type LayoutChangeEvent,
  Platform,
  StyleSheet,
  View,
} from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  type SharedValue,
  useAnimatedReaction,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import {
  finishLaunch,
  getLaunchPhase,
  isLaunchCovering,
  type LaunchPhase,
  startLaunchExit,
  subscribeLaunchPhase,
} from '../../services/launchState';
import { hideNativeSplash } from '../../services/nativeSplash';
import {
  curtainUncoversTop,
  homeWordmarkRect,
  LAUNCH_CIRCLES,
  launchLayout,
  wordmarkDock,
} from '../../utils/launchLayout';
import {
  LAUNCH_EASE,
  LAUNCH_EXIT,
  LAUNCH_EXIT_MS,
  LAUNCH_INTRO,
  LAUNCH_INTRO_MS,
  type LaunchStep,
  stepProgress,
} from '../../utils/launchTimeline';
import { IosStatusBarStyle } from '../atoms/IosStatusBarStyle';

// 앱을 켤 때 보이는 시작 애니메이션(시안 A "생각이 떠오르는 담이").
// 코랄 바탕에서 담이가 올라오고, 생각 방울 다음에 구름이 부풀며 PickTrip이 써진다. 앱 준비가 끝나면
// 워드마크가 홈 머리 로고 자리로 들어가고, 담이는 내려가며, 바탕이 위로 걷혀 이미 그려진 홈이 드러난다.
//
// LaunchGate가 내비게이션을 감싸고 그 위에 오버레이를 덮는다. 아래의 앱 안 스플래시(Auth)가 로그인·바구니
// 복원을 마치고 홈으로 넘어가면 services/launchState가 알려 준다. 딥 링크로 열리면 오버레이 없이 지나간다.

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
// UI 스레드 애니메이션의 끝 알림이 늦거나 오지 않을 때를 대비한 여유.
const CALLBACK_GRACE_MS = 500;

const OVERSHOOT = Easing.bezierFn(...LAUNCH_EASE.overshoot);
const SMOOTH = Easing.bezierFn(...LAUNCH_EASE.smooth);
const EXIT = Easing.bezierFn(...LAUNCH_EASE.exit);
const SINK = Easing.bezierFn(...LAUNCH_EASE.sink);

type Stage = 'loading' | 'intro' | 'exit';

interface PuffProps {
  x: number;
  y: number;
  r: number;
  s: number;
  step: LaunchStep;
  clock: SharedValue<number>;
}

// 구름 상자 안의 흰 원 하나. 정해진 때에 0에서 살짝 넘치게 커진다.
const Puff = memo(function Puff({ x, y, r, s, step, clock }: PuffProps) {
  const { start, duration } = step;
  const style = useAnimatedStyle(() => {
    const p = stepProgress(clock.value, { start, duration });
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
});

interface LaunchStatusBarProps {
  exitClock: SharedValue<number>;
  reduce: boolean;
  // 바탕 양 끝이 상태 바를 벗어나는 걷힘 정도(curtainUncoversTop)
  uncoverAt: number;
}

// 덮고 있는 동안 상태 바 아이콘을 밝게 두고, 바탕이 상태 바를 벗어나면 어둡게 바꾼다(아래가 흰 홈이다).
// 바뀔 때 걷히는 그림 전체를 다시 그리지 않도록 따로 둔다.
function LaunchStatusBar({ exitClock, reduce, uncoverAt }: LaunchStatusBarProps) {
  const [uncovered, setUncovered] = useState(false);
  const markUncovered = useCallback(() => setUncovered(true), []);
  useAnimatedReaction(
    () => !reduce && EXIT(stepProgress(exitClock.value, LAUNCH_EXIT.curtain)) >= uncoverAt,
    (now, previous) => {
      if (now && !previous) scheduleOnRN(markUncovered);
    },
  );
  const style = uncovered ? 'dark' : 'light';
  useEffect(() => {
    setStatusBarStyle(style);
    return () => setStatusBarStyle('dark');
  }, [style]);
  return <IosStatusBarStyle style={style} />;
}

interface LaunchOverlayProps {
  phase: LaunchPhase;
  onDone: () => void;
}

function LaunchOverlay({ phase, onDone }: LaunchOverlayProps) {
  const reduceMotion = useReducedMotion();
  const insets = useSafeAreaInsets();
  // 실제로 덮는 크기. 첫 측정 전에는 창 크기를 쓴다(Android는 창 크기가 시스템 막대를 뺄 수 있다).
  const [size, setSize] = useState(() => {
    const { width, height } = Dimensions.get('window');
    return { width, height };
  });
  const [laidOut, setLaidOut] = useState(false);
  const [stage, setStage] = useState<Stage>('loading');
  const [introDone, setIntroDone] = useState(false);
  const loaded = useRef(0);

  // 들어오는 시계(0 → LAUNCH_INTRO_MS)와 나가는 시계(0 → 나가는 시간). 모든 동작은 이 두 값에서 계산한다.
  // 동작 줄이기에서는 처음부터 마지막 장면이다.
  const clock = useSharedValue(reduceMotion ? LAUNCH_INTRO_MS : 0);
  const exitClock = useSharedValue(0);

  const startIntro = useCallback(() => {
    setStage((prev) => (prev === 'loading' ? 'intro' : prev));
  }, []);
  const onImageLoaded = useCallback(() => {
    loaded.current += 1;
    if (loaded.current >= IMAGE_COUNT) startIntro();
  }, [startIntro]);
  const markIntroDone = useCallback(() => setIntroDone(true), []);

  useEffect(() => {
    const timer = setTimeout(startIntro, IMAGE_WAIT_MS);
    return () => clearTimeout(timer);
  }, [startIntro]);

  // 첫 장면이 자리를 잡으면 네이티브 스플래시를 내린다. 평소에는 바탕만 보이는 장면이라 바로 내리고,
  // 동작 줄이기에서는 완성 장면이 처음부터 보이므로 그림을 다 불러온 뒤(또는 기다림이 끝난 뒤) 내린다.
  useEffect(() => {
    if (!laidOut) return;
    if (reduceMotion && stage === 'loading') return;
    hideNativeSplash();
  }, [laidOut, reduceMotion, stage]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: 시계(shared value)는 의존성이 아니다
  useEffect(() => {
    if (stage !== 'intro') return;
    if (reduceMotion) {
      clock.value = LAUNCH_INTRO_MS;
      setIntroDone(true);
      return;
    }
    // 끝 시점은 UI 스레드 시계가 알린다(JS 타이머와 어긋나 덜 펼쳐진 채 걷히지 않게). 타이머는 대비책이다.
    clock.value = withTiming(
      LAUNCH_INTRO_MS,
      { duration: LAUNCH_INTRO_MS, easing: Easing.linear, reduceMotion: ReduceMotion.Never },
      (finished) => {
        if (finished) scheduleOnRN(markIntroDone);
      },
    );
    const timer = setTimeout(markIntroDone, LAUNCH_INTRO_MS + CALLBACK_GRACE_MS);
    return () => clearTimeout(timer);
  }, [stage]);

  // 들어오는 동작이 끝났고 아래가 홈이면 걷어 내기 시작한다.
  useEffect(() => {
    if (stage === 'intro' && introDone && phase === 'ready') setStage('exit');
  }, [stage, introDone, phase]);

  // 걷어 내기. 단계 전환과 분리해 두어야 setStage('exit')가 이 타이머를 지우지 않는다.
  // biome-ignore lint/correctness/useExhaustiveDependencies: 시계(shared value)는 의존성이 아니다
  useEffect(() => {
    if (stage !== 'exit') return;
    startLaunchExit();
    clock.value = LAUNCH_INTRO_MS;
    const duration = reduceMotion ? REDUCED_FADE_MS : LAUNCH_EXIT_MS;
    exitClock.value = withTiming(
      duration,
      { duration, easing: Easing.linear, reduceMotion: ReduceMotion.Never },
      (finished) => {
        if (finished) scheduleOnRN(onDone);
      },
    );
    const timer = setTimeout(onDone, duration + CALLBACK_GRACE_MS);
    return () => clearTimeout(timer);
  }, [stage]);

  const { width, height } = size;
  const layout = useMemo(() => launchLayout(width, height), [width, height]);
  const target = useMemo(() => homeWordmarkRect(insets.top), [insets.top]);
  const dock = useMemo(() => wordmarkDock(layout.word, target), [layout, target]);

  // 애니메이션 스타일에는 숫자만 넘긴다(객체를 넘기면 다시 그릴 때마다 UI 스레드 매퍼가 새로 걸린다).
  const s = layout.scale;
  const wordWidth = layout.word.width;
  const damiHidden = layout.dami.height + 40;
  const { translateX: dockX, translateY: dockY, scale: dockScale } = dock;
  // 구름은 워드마크가 들어가는 쪽으로 줄며 사라진다.
  const cloudDx = target.left + target.width / 2 - (layout.cloud.left + layout.cloud.width / 2);
  const cloudDy = target.top + target.height / 2 - (layout.cloud.top + layout.cloud.height / 2);
  // 바탕 아래 가장자리를 반원으로 둥글게 해 걷힐 때 둥근 끝이 보이게 한다. 둥근 부분은 처음에 화면 밖에
  // 있고, 바탕 전체(화면 + 반원)가 위로 올라간다. 모양은 utils/launchLayout curtainEdgeY와 같다.
  const curve = width / 2;
  const curtainTravel = height + curve;
  const reduce = reduceMotion;

  const rootStyle = useAnimatedStyle(() => ({
    opacity: reduce ? 1 - Math.min(1, exitClock.value / REDUCED_FADE_MS) : 1,
  }));
  const curtainStyle = useAnimatedStyle(() => {
    const p = reduce ? 0 : EXIT(stepProgress(exitClock.value, LAUNCH_EXIT.curtain));
    return { transform: [{ translateY: -curtainTravel * p }] };
  });
  const gradientStyle = useAnimatedStyle(() => ({
    opacity: FADE_GRADIENT_IN && !reduce ? stepProgress(clock.value, LAUNCH_INTRO.gradient) : 1,
  }));
  const damiStyle = useAnimatedStyle(() => {
    const t = clock.value;
    const rise = OVERSHOOT(stepProgress(t, LAUNCH_INTRO.dami));
    const bob = Math.sin(Math.PI * stepProgress(t, LAUNCH_INTRO.bob)) * 10 * s;
    const sink = reduce ? 0 : SINK(stepProgress(exitClock.value, LAUNCH_EXIT.dami));
    return { transform: [{ translateY: damiHidden * (1 - rise) - bob + damiHidden * sink }] };
  });
  const shadowStyle = useAnimatedStyle(() => ({
    opacity: stepProgress(clock.value, LAUNCH_INTRO.shadow),
  }));
  const cloudStyle = useAnimatedStyle(() => {
    const p = reduce ? 0 : EXIT(stepProgress(exitClock.value, LAUNCH_EXIT.cloud));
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
    width: wordWidth * SMOOTH(stepProgress(clock.value, LAUNCH_INTRO.word)),
  }));
  const wordStyle = useAnimatedStyle(() => {
    const p = reduce ? 0 : EXIT(stepProgress(exitClock.value, LAUNCH_EXIT.word));
    return {
      transform: [
        { translateX: dockX * p },
        { translateY: dockY * p },
        { scale: 1 + (dockScale - 1) * p },
      ],
    };
  });

  const onLayout = (event: LayoutChangeEvent) => {
    const { width: w, height: h } = event.nativeEvent.layout;
    if (w <= 0 || h <= 0) return;
    // Android 소수 밀도에서 창 크기와 레이아웃 크기가 아주 조금 달라 매번 다시 그리지 않게 한다.
    if (Math.abs(w - width) > 0.5 || Math.abs(h - height) > 0.5) setSize({ width: w, height: h });
    setLaidOut(true);
  };

  const [bigDot, smallDot] = LAUNCH_CIRCLES.dots;
  const exiting = stage === 'exit';

  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, rootStyle]}
      pointerEvents={exiting ? 'none' : 'auto'}
      onLayout={onLayout}
      accessible={!exiting}
      accessibilityRole="image"
      accessibilityLabel="PickTrip, 불러오는 중"
      accessibilityState={{ busy: true }}
      accessibilityViewIsModal={!exiting}
      accessibilityElementsHidden={exiting}
      importantForAccessibility={exiting ? 'no-hide-descendants' : 'yes'}
    >
      <LaunchStatusBar
        exitClock={exitClock}
        reduce={reduce}
        uncoverAt={curtainUncoversTop(width, height, insets.top)}
      />
      <Animated.View
        style={[
          styles.curtain,
          {
            height: curtainTravel,
            borderBottomLeftRadius: curve,
            borderBottomRightRadius: curve,
          },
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

// 내비게이션(children)을 감싸고, 앱을 켤 때 그 위에 시작 애니메이션을 덮는다.
// 덮고 있는 동안에는 아래 화면을 VoiceOver·TalkBack에서 숨긴다.
export function LaunchGate({ children }: { children: ReactNode }) {
  const phase = useSyncExternalStore(subscribeLaunchPhase, getLaunchPhase);
  const covering = isLaunchCovering(phase);

  return (
    <>
      <View
        style={styles.fill}
        accessibilityElementsHidden={covering}
        importantForAccessibility={covering ? 'no-hide-descendants' : 'auto'}
      >
        {children}
      </View>
      {/* pending(딥 링크 확인 중)에는 네이티브 스플래시가 덮고 있으니 아직 그리지 않는다. */}
      {(phase === 'waiting' || phase === 'ready' || phase === 'exiting') && (
        <LaunchOverlay phase={phase} onDone={finishLaunch} />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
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
