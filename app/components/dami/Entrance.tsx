import { createContext, type ReactNode, useContext, useEffect, useState } from 'react';
import { Platform, type StyleProp, View, type ViewProps, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import type { DamiChatMessage } from '../../hooks/useDamiChat';
import { EnteringContext, type FloatingShadow, useFloatingShadow } from './damiFloating';
import {
  createEntranceStage,
  ENTRANCE_MIN_OPACITY,
  ENTRANCE_MS,
  ENTRANCE_SHIFT,
  type EntranceStage,
  type MessageToken,
} from './entranceRules';

interface EntranceScopeValue {
  stage: EntranceStage;
  // 움직이지 않을 말(지난 답)이면 null
  token: MessageToken | null;
  index: number;
}

const EntranceContext = createContext<EntranceScopeValue | null>(null);

// typingAt: '찾는 중' 줄이 사라지면 그 자리에 들어설 말의 순서. 기다리지 않으면 -1.
export function useEntranceStage(messages: DamiChatMessage[], typingAt: number): EntranceStage {
  const [stage] = useState(() => createEntranceStage(messages, typingAt >= 0));
  // 자식의 effect가 먼저 돌므로, 이번에 그린 요소가 차례를 잡은 뒤에 기록된다.
  useEffect(() => stage.commit(messages, typingAt));
  return stage;
}

// 말 하나의 범위. 안의 Appear가 어느 말의 요소인지 알게 한다.
export function EntranceScope({
  stage,
  token,
  index = -1,
  children,
}: Omit<EntranceScopeValue, 'index'> & { index?: number; children: ReactNode }) {
  return (
    <EntranceContext.Provider value={{ stage, token, index }}>{children}</EntranceContext.Provider>
  );
}

interface AppearProps {
  // 말 하나 안에서 겹치지 않는 이름. 이 이름으로 한 번만 나타난다.
  name: string;
  // 바로 다음 요소와 함께 나타난다.
  withNext?: boolean;
  // '찾는 중' 줄이 있던 자리에 답이 들어설 때. stay면 그대로 두고, fade면 옮기지 않고 반쯤 보이는 데서 시작한다.
  inPlace?: 'stay' | 'fade';
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
}

type EntranceStart = { opacity: number; shift: number };

const RISE: EntranceStart = { opacity: ENTRANCE_MIN_OPACITY, shift: ENTRANCE_SHIFT };
const FADE_IN_PLACE: EntranceStart = { opacity: 0.5, shift: 0 };

// 새로 온 답의 요소 하나. 그려진 순서대로 차례를 잡으므로 Appear 안에 Appear를 넣지 않는다(안쪽이 먼저 잡는다).
// 크기는 처음부터 최종 크기고 투명도와 이동만 바뀐다. 유리 부품은 부모가 투명하면 사라지므로 넣지 않는다.
export function Appear(props: AppearProps) {
  const scope = useContext(EntranceContext);
  // 같은 자리에 다음 말이 오면(지도의 내 말풍선) 처음부터 다시 판단한다.
  return <AppearOnce key={scope?.index} {...props} scope={scope} />;
}

function AppearOnce({
  name,
  withNext = false,
  inPlace,
  style,
  children,
  scope,
}: AppearProps & { scope: EntranceScopeValue | null }) {
  const reduceMotion = useReducedMotion();
  // 처음 그릴 때 한 번만 정한다. 도중에 바뀌면 안의 부품이 다시 마운트돼 고르던 값이 날아간다.
  const [start] = useState<EntranceStart | null>(() => {
    if (!scope || scope.token === null || reduceMotion) return null;
    if (!scope.stage.waits(scope.token, name)) return null;
    if (!inPlace || !scope.stage.takesTypingPlace(scope.index)) return RISE;
    return inPlace === 'fade' ? FADE_IN_PLACE : null;
  });
  const stage = scope?.stage;
  const token = scope?.token ?? null;
  // biome-ignore lint/correctness/useExhaustiveDependencies: 처음 그려졌을 때 한 번만 적는다
  useEffect(() => {
    if (stage && token !== null) stage.markPlayed(token, name);
  }, []);

  if (!stage || !start) {
    return (
      <View style={style} pointerEvents="box-none">
        {children}
      </View>
    );
  }
  return (
    <Rising stage={stage} start={start} withNext={withNext} style={style}>
      {children}
    </Rising>
  );
}

function Rising({
  stage,
  start,
  withNext,
  style,
  children,
}: Pick<AppearProps, 'style' | 'children'> & {
  stage: EntranceStage;
  start: EntranceStart;
  withNext: boolean;
}) {
  const progress = useSharedValue(0);
  const [entering, setEntering] = useState(Platform.OS === 'android');

  // biome-ignore lint/correctness/useExhaustiveDependencies: 처음 그려졌을 때 한 번만 시작한다
  useEffect(() => {
    const delay = stage.schedule(Date.now(), withNext);
    progress.value = withDelay(
      delay,
      withTiming(1, { duration: ENTRANCE_MS, easing: Easing.out(Easing.cubic) }),
    );
    if (!entering) return;
    const timer = setTimeout(() => setEntering(false), delay + ENTRANCE_MS);
    return () => clearTimeout(timer);
  }, []);

  const { opacity, shift } = start;
  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity + (1 - opacity) * progress.value,
    transform: [{ translateY: (1 - progress.value) * shift }],
  }));

  return (
    <EnteringContext.Provider value={entering}>
      <Animated.View style={[style, animatedStyle]} pointerEvents="box-none">
        {children}
      </Animated.View>
    </EnteringContext.Provider>
  );
}

// Appear 안에서 그림자를 다는 View. Appear와 같은 컴포넌트에서 그리면 useFloatingShadow를 쓸 수 없어 따로 둔다.
export function RaisedView({
  shadow,
  ...props
}: ViewProps & { shadow: FloatingShadow | false; children?: ReactNode }) {
  return shadow ? <ShadowView {...props} shadow={shadow} /> : <View {...props} />;
}

function ShadowView({ shadow, style, ...props }: ViewProps & { shadow: FloatingShadow }) {
  return <View {...props} style={[style, useFloatingShadow(shadow)]} />;
}
