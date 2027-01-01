import { Ionicons } from '@expo/vector-icons';
import { type ReactNode, useEffect, useState } from 'react';
import {
  type Insets,
  Text,
  type TextLayoutEvent,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  type SharedValue,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import { HOME_THEME } from '../../constants/homeTheme';
import { WORD_WRAP } from '../../constants/textWrap';
import { FONT } from '../../constants/typography';
import { LIQUID_GLASS } from '../../services/liquidGlass';
import type { IoniconName } from '../../types/icon';
import { GlassPressable } from '../atoms/GlassPressable';
import { SkeletonBox } from '../dami/a2ui/SkeletonBox';
import { DamiAvatar } from '../dami/DamiAvatar';
import { FLOATING_BUTTON_SHADOW, useFloatingShadow } from '../dami/damiFloating';
import { Appear, RaisedView } from '../dami/Entrance';
import { clampLines, MAX_BUBBLE_LINES, SEARCHING_TEXT, tightenClamp } from './conversationRules';

// 지도 위 말풍선과 전체 대화의 말풍선. flat이면 흰 창 위라서 그림자 없이 회색 바탕으로 그린다.

const BUBBLE_MAX_WIDTH = 300;
const BUBBLE_PADDING = 15;
const FONT_SIZE = 15;
// "… 더 보기"가 차지하는 폭(글자 크기의 배수)
const MORE_EMS = 5;

const Row = styled(View)`
  flex-direction: row;
  align-items: flex-end;
  justify-content: space-between;
  gap: 10px;
`;

const UserSlot = styled(Appear)`
  flex-shrink: 1;
  margin-left: auto;
`;

const UserBubble = styled(RaisedView)`
  padding: 9px ${BUBBLE_PADDING}px;
  border-radius: 20px;
  border-bottom-right-radius: 6px;
  background-color: ${COLORS.coral600};
`;

const UserText = styled(Text).attrs(WORD_WRAP)`
  font-family: ${FONT.regular};
  font-size: ${FONT_SIZE}px;
  line-height: 22px;
  color: ${COLORS.white};
`;

const DamiRow = styled(View)`
  flex-direction: row;
  align-items: flex-start;
  gap: 8px;
`;

const Face = styled(RaisedView)<{ $flat: boolean }>`
  padding: 1px;
  border-radius: 17px;
  background-color: ${({ $flat }) => ($flat ? 'transparent' : COLORS.white)};
`;

const Column = styled(View)`
  flex-shrink: 1;
  align-items: flex-start;
  gap: 6px;
`;

// 말풍선과 그 오른쪽의 신고 깃발. 깃발은 늘 같은 폭이라 말풍선이 남은 폭에서 줄을 다시 잰다.
const BubbleRow = styled(View)`
  flex-direction: row;
  align-items: flex-start;
  max-width: 100%;
`;

const BubbleSlot = styled(View)`
  flex-shrink: 1;
  max-width: ${BUBBLE_MAX_WIDTH}px;
`;

const Below = styled(View)`
  max-width: ${BUBBLE_MAX_WIDTH}px;
`;

const Bubble = styled(RaisedView)<{ $flat: boolean }>`
  padding: 10px ${BUBBLE_PADDING}px;
  border-radius: 20px;
  border-top-left-radius: 6px;
  background-color: ${({ $flat }) => ($flat ? HOME_THEME.damiBubbleBg : COLORS.white)};
`;

const DamiText = styled(Text).attrs(WORD_WRAP)`
  font-family: ${FONT.regular};
  font-size: ${FONT_SIZE}px;
  line-height: 22px;
  color: ${COLORS.ink900};
`;

const More = styled(Text)`
  font-family: ${FONT.bold};
`;

const Controls = styled(View)`
  flex-direction: row;
  gap: 6px;
`;

const RoundButton = styled(TouchableOpacity)`
  width: 36px;
  height: 36px;
  border-radius: 18px;
  align-items: center;
  justify-content: center;
  border-width: 1px;
  border-color: ${HOME_THEME.glassLine};
  background-color: ${HOME_THEME.glassFill};
`;

const GLASS_ROUND = {
  width: 36,
  height: 36,
  alignItems: 'center',
  justifyContent: 'center',
} as const;

interface MapRoundButtonProps {
  icon: IoniconName;
  accessibilityLabel: string;
  hitSlop?: number | Insets;
  // 무언가를 펼치고 접는 버튼일 때만 준다.
  expanded?: boolean;
  onPress: () => void;
}

// 지도 위 36px 둥근 버튼. 유리를 쓸 수 있으면 유리로 그린다.
export function MapRoundButton({
  icon,
  accessibilityLabel,
  hitSlop = 4,
  expanded,
  onPress,
}: MapRoundButtonProps) {
  const press = {
    onPress,
    hitSlop,
    accessibilityLabel,
    accessibilityRole: 'button',
    accessibilityState: expanded === undefined ? undefined : { expanded },
  } as const;
  const iconNode = <Ionicons name={icon} size={18} color={COLORS.ink700} />;
  return LIQUID_GLASS ? (
    <GlassPressable
      {...press}
      radius={18}
      style={GLASS_ROUND}
      fallbackStyle={null}
      fallbackActiveOpacity={0.7}
    >
      {iconNode}
    </GlassPressable>
  ) : (
    <RoundButton {...press} activeOpacity={0.7} style={FLOATING_BUTTON_SHADOW}>
      {iconNode}
    </RoundButton>
  );
}

export function UserSpeech({
  text,
  flat = false,
  children,
}: {
  text: string | null;
  flat?: boolean;
  children?: ReactNode;
}) {
  return (
    <Row pointerEvents="box-none">
      {children}
      {text === null ? null : (
        <UserSlot name="bubble" style={flat && { maxWidth: BUBBLE_MAX_WIDTH }}>
          <UserBubble shadow={!flat && FLOATING_BUTTON_SHADOW}>
            <UserText numberOfLines={flat ? undefined : MAX_BUBBLE_LINES}>{text}</UserText>
          </UserBubble>
        </UserSlot>
      )}
    </Row>
  );
}

// 두 버튼이 6px 떨어져 있어 안쪽은 3px만 넓힌다.
const EXPAND_SLOP = { top: 4, bottom: 4, left: 5, right: 3 } as const;
const FOLD_SLOP = { top: 4, bottom: 4, left: 3, right: 5 } as const;

export function ChatControls({ onExpand, onFold }: { onExpand: () => void; onFold: () => void }) {
  return (
    <Controls pointerEvents="box-none">
      <MapRoundButton
        icon="resize-outline"
        accessibilityLabel="대화 전체 보기"
        hitSlop={EXPAND_SLOP}
        onPress={onExpand}
      />
      <MapRoundButton
        icon="chevron-down"
        accessibilityLabel="대화 접기"
        hitSlop={FOLD_SLOP}
        onPress={onFold}
      />
    </Controls>
  );
}

// 담이의 말 한 줄: 얼굴 + 말풍선(과 신고 깃발), 그 아래 조건 칩.
function DamiSpeechRow({
  mood,
  flat,
  bubble,
  flag,
  children,
}: {
  mood: string;
  flat: boolean;
  bubble: ReactNode;
  flag?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <DamiRow pointerEvents="box-none">
      <Appear name="face" withNext inPlace="stay">
        <Face $flat={flat} shadow={!flat && FLOATING_BUTTON_SHADOW}>
          <DamiAvatar mood={mood} />
        </Face>
      </Appear>
      <Column pointerEvents="box-none">
        <Appear name="bubble" inPlace="fade">
          <BubbleRow pointerEvents="box-none">
            <BubbleSlot>{bubble}</BubbleSlot>
            {flag}
          </BubbleRow>
        </Appear>
        {children && <Below pointerEvents="box-none">{children}</Below>}
      </Column>
    </DamiRow>
  );
}

// 네 줄까지만 보이고, 넘치면 말풍선 전체가 '더 보기'가 된다.
function ClampedBubble({ text, onMore }: { text: string; onMore: () => void }) {
  const { fontScale, width } = useWindowDimensions();
  // 글자 크기나 화면 폭이 바뀌면 줄도 달라져 처음부터 다시 잰다.
  const layoutKey = `${fontScale}-${width}`;
  const clampKey = `${layoutKey}-${text}`;
  const [clamped, setClamped] = useState<{ key: string; short: string } | null>(null);
  const short = clamped?.key === clampKey ? clamped.short : null;

  const measure = (event: TextLayoutEvent) => {
    const { lines } = event.nativeEvent;
    const next =
      short === null
        ? clampLines(lines, MORE_EMS * FONT_SIZE * fontScale)
        : tightenClamp(short, lines);
    if (next !== null) setClamped({ key: clampKey, short: next });
  };

  if (short === null) {
    return (
      <Bubble $flat={false} shadow={FLOATING_BUTTON_SHADOW}>
        <DamiText
          key={layoutKey}
          accessibilityLiveRegion="polite"
          // 한 줄 더 그려 봐야 넘치는지 알 수 있다.
          numberOfLines={MAX_BUBBLE_LINES + 1}
          onTextLayout={measure}
        >
          {text}
        </DamiText>
      </Bubble>
    );
  }
  return (
    <TouchableOpacity
      onPress={onMore}
      activeOpacity={0.85}
      accessibilityRole="button"
      accessibilityLabel={`${text} 더 보기`}
      accessibilityHint="대화 전체 보기에서 이 답부터 보여요"
    >
      <Bubble $flat={false} shadow={FLOATING_BUTTON_SHADOW}>
        <DamiText onTextLayout={measure}>
          {short}
          {'… '}
          <More>더 보기</More>
        </DamiText>
      </Bubble>
    </TouchableOpacity>
  );
}

interface DamiSpeechProps {
  mood: string;
  text: string;
  // 흰 창 위에 그린다. 이때는 글을 줄이지 않는다.
  flat?: boolean;
  onMore?: () => void;
  // 말풍선 오른쪽 옆의 신고 깃발. 앱이 만든 말풍선에는 없다.
  flag?: ReactNode;
  children?: ReactNode;
}

export function DamiSpeech({ mood, text, flat = false, onMore, flag, children }: DamiSpeechProps) {
  const bubble =
    onMore && !flat ? (
      <ClampedBubble text={text} onMore={onMore} />
    ) : (
      <Bubble $flat={flat} shadow={!flat && FLOATING_BUTTON_SHADOW}>
        <DamiText accessibilityLiveRegion="polite">{text}</DamiText>
      </Bubble>
    );
  return (
    <DamiSpeechRow mood={mood} flat={flat} bubble={bubble} flag={flag}>
      {children}
    </DamiSpeechRow>
  );
}

const TypingLine = styled(View)`
  flex-direction: row;
  align-items: center;
  gap: 9px;
`;

const Dots = styled(View)`
  flex-direction: row;
  gap: 4px;
`;

const DOT_CYCLE_MS = 1200;
// 움직이지 않을 때의 옅기. 개수만큼 점을 그린다.
const DOT_OPACITIES = [1, 0.6, 0.3];

function TypingDot({ index, progress }: { index: number; progress: SharedValue<number> }) {
  const reduceMotion = useReducedMotion();
  const style = useAnimatedStyle(() => {
    if (reduceMotion) return { opacity: DOT_OPACITIES[index] };
    const phase = (progress.value + 1 - index / DOT_OPACITIES.length) % 1;
    return { opacity: 0.3 + 0.7 * Math.abs(phase * 2 - 1) };
  });
  return (
    <Animated.View
      style={[{ width: 6, height: 6, borderRadius: 3, backgroundColor: COLORS.coral500 }, style]}
    />
  );
}

function TypingDots() {
  const reduceMotion = useReducedMotion();
  const progress = useSharedValue(0);
  useEffect(() => {
    if (reduceMotion) return;
    progress.value = withRepeat(
      withTiming(1, { duration: DOT_CYCLE_MS, easing: Easing.linear }),
      -1,
      false,
    );
    return () => cancelAnimation(progress);
  }, [reduceMotion, progress]);
  return (
    <Dots>
      {DOT_OPACITIES.map((opacity, index) => (
        <TypingDot key={opacity} index={index} progress={progress} />
      ))}
    </Dots>
  );
}

// 답을 쓰는 중.
export function DamiTyping({ text = SEARCHING_TEXT, flat = false }) {
  return (
    <DamiSpeechRow
      mood="thinking"
      flat={flat}
      bubble={
        <Bubble
          $flat={flat}
          shadow={!flat && FLOATING_BUTTON_SHADOW}
          accessible
          accessibilityLabel={text}
          accessibilityLiveRegion="polite"
        >
          <TypingLine>
            <DamiText>{text}</DamiText>
            <TypingDots />
          </TypingLine>
        </Bubble>
      }
    />
  );
}

const SkeletonRow = styled(View)`
  flex-direction: row;
  gap: 8px;
`;

const SkeletonCard = styled(View)`
  width: 276px;
  height: 84px;
  padding: 0 12px;
  border-radius: 18px;
  background-color: ${COLORS.white};
  flex-direction: row;
  align-items: center;
  gap: 11px;
`;

const SkeletonLines = styled(View)`
  gap: 8px;
`;

// 장소 카드가 올 자리. 옆 카드가 살짝 보이게 화면 끝까지 이어진다.
export function SkeletonCards() {
  const shadow = useFloatingShadow(FLOATING_BUTTON_SHADOW);
  return (
    <SkeletonRow
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {['first', 'second'].map((key) => (
        <SkeletonCard key={key} style={shadow}>
          <SkeletonBox width={60} height={60} radius={12} />
          <SkeletonLines>
            <SkeletonBox width={78} height={13} radius={6} />
            <SkeletonBox width={138} height={10} radius={6} />
            <SkeletonBox width={104} height={10} radius={6} />
          </SkeletonLines>
        </SkeletonCard>
      ))}
    </SkeletonRow>
  );
}
