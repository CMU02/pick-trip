import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import { WORD_WRAP } from '../../constants/textWrap';
import { FONT } from '../../constants/typography';
import { useIosAnnouncement } from '../../hooks/useIosAnnouncement';
import type { DamiMood } from '../../types/dami';
import type { IoniconName } from '../../types/icon';
import { DamiAvatar } from '../dami/DamiAvatar';
import { FLOATING_CARD_SHADOW, FLOATING_PRIMARY_DISABLED } from '../dami/damiFloating';

// 지도 위에 띄우는 흰 카드(지도 요약·간단 정보·조건 고치기·오류)가 함께 쓰는 틀과 버튼.

const Card = styled(View)`
  padding: 15px 16px;
  border-radius: 20px;
  background-color: ${COLORS.white};
`;

export function MapCard({ children }: { children: ReactNode }) {
  return <Card style={FLOATING_CARD_SHADOW}>{children}</Card>;
}

const Heading = styled(View)`
  flex-direction: row;
  align-items: center;
  gap: 10px;
`;

const HeadingTexts = styled(View)`
  flex: 1;
`;

export const MapCardTitle = styled(Text).attrs(WORD_WRAP)`
  font-family: ${FONT.semibold};
  font-size: 15px;
  line-height: 21px;
  color: ${COLORS.ink900};
`;

const HeadingSub = styled(Text).attrs(WORD_WRAP)`
  font-family: ${FONT.regular};
  font-size: 12.5px;
  line-height: 18px;
  color: ${COLORS.gray500};
`;

interface MapCardHeadingProps {
  mood: DamiMood;
  title: string;
  sub?: string;
}

// 담이 얼굴과 한 줄 제목. 상태가 바뀌면(불러오는 중 → 실패 등) 화면 읽기가 다시 읽는다.
export function MapCardHeading({ mood, title, sub }: MapCardHeadingProps) {
  useIosAnnouncement([title, sub].filter(Boolean).join('. '));
  return (
    <Heading accessible accessibilityLiveRegion="polite">
      <DamiAvatar mood={mood} />
      <HeadingTexts>
        <MapCardTitle>{title}</MapCardTitle>
        {sub ? <HeadingSub>{sub}</HeadingSub> : null}
      </HeadingTexts>
    </Heading>
  );
}

export const MapCardActions = styled(View)`
  flex-direction: row;
  gap: 8px;
  margin-top: 13px;
`;

const Button = styled(TouchableOpacity)<{ $primary: boolean }>`
  flex: 1;
  min-height: 42px;
  padding: 8px 12px;
  border-radius: 21px;
  border-width: ${({ $primary }) => ($primary ? 0 : 1)}px;
  border-color: ${COLORS.lineStrong};
  background-color: ${({ $primary, disabled }) =>
    $primary ? (disabled ? FLOATING_PRIMARY_DISABLED : COLORS.coral500) : COLORS.white};
  flex-direction: row;
  align-items: center;
  justify-content: center;
  gap: 5px;
`;

const ButtonLabel = styled(Text)<{ $primary: boolean; $disabled: boolean }>`
  flex-shrink: 1;
  text-align: center;
  font-family: ${FONT.semibold};
  font-size: 13.5px;
  line-height: 18px;
  color: ${({ $primary, $disabled }) =>
    $primary ? COLORS.white : $disabled ? COLORS.ink500 : COLORS.ink900};
`;

interface MapCardButtonProps {
  label: string;
  icon?: IoniconName;
  primary?: boolean;
  disabled?: boolean;
  // 켜고 끄는 버튼일 때만 준다.
  selected?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  onPress: () => void;
}

// 카드 아래 줄을 나눠 쓰는 버튼. MapCardActions 안에 둔다.
export function MapCardButton({
  label,
  icon,
  primary = false,
  disabled = false,
  selected,
  accessibilityLabel,
  accessibilityHint,
  onPress,
}: MapCardButtonProps) {
  return (
    <Button
      $primary={primary}
      disabled={disabled}
      onPress={onPress}
      activeOpacity={0.8}
      hitSlop={{ top: 2, bottom: 2 }}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled, ...(selected === undefined ? null : { selected }) }}
    >
      {icon ? (
        <Ionicons
          name={icon}
          size={16}
          color={primary ? COLORS.white : disabled ? COLORS.ink500 : COLORS.ink900}
        />
      ) : null}
      <ButtonLabel $primary={primary} $disabled={disabled}>
        {label}
      </ButtonLabel>
    </Button>
  );
}

const Close = styled(TouchableOpacity)`
  width: 36px;
  height: 36px;
  margin: -8px -8px -8px 0;
  align-items: center;
  justify-content: center;
`;

// 카드 오른쪽 위 닫기.
export function MapCardClose({
  accessibilityLabel,
  onPress,
}: {
  accessibilityLabel: string;
  onPress: () => void;
}) {
  return (
    <Close
      onPress={onPress}
      activeOpacity={0.6}
      hitSlop={4}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
    >
      <Ionicons name="close" size={21} color={COLORS.ink700} />
    </Close>
  );
}
