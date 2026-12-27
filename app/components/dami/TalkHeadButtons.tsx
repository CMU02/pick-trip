import { Ionicons } from '@expo/vector-icons';
import { Text, TouchableOpacity } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import { FONT } from '../../constants/typography';
import type { IoniconName } from '../../types/icon';

// 담이 대화 화면들의 머리에 놓는 작은 버튼. 지도의 전체 대화, 대시보드 채팅, 대화 탭이 같은 모양을 쓴다.

const Round = styled(TouchableOpacity)<{ $dimmed: boolean }>`
  width: 36px;
  height: 36px;
  border-radius: 18px;
  border-width: 1px;
  border-color: ${({ $dimmed }) => ($dimmed ? COLORS.line : COLORS.lineStrong)};
  background-color: ${COLORS.white};
  align-items: center;
  justify-content: center;
`;

const Pill = styled(TouchableOpacity)<{ $dimmed: boolean; $icon: boolean }>`
  min-height: 36px;
  padding: 7px 13px 7px ${({ $icon }) => ($icon ? 10 : 13)}px;
  border-radius: 18px;
  border-width: 1px;
  border-color: ${({ $dimmed }) => ($dimmed ? COLORS.line : COLORS.lineStrong)};
  background-color: ${COLORS.white};
  flex-direction: row;
  align-items: center;
  gap: 5px;
`;

const PillLabel = styled(Text)<{ $color: string }>`
  font-family: ${FONT.semibold};
  font-size: 13px;
  color: ${({ $color }) => $color};
`;

const colorOf = (dimmed: boolean, danger = false) => {
  if (dimmed) return COLORS.ink500;
  return danger ? COLORS.coral600 : COLORS.ink900;
};

interface NewTalkButtonProps {
  // 담이가 답하는 중. 흐리게 보이지만 누르면 까닭을 알려 주도록 막지는 않는다.
  waiting: boolean;
  onPress: () => void;
}

export function NewTalkButton({ waiting, onPress }: NewTalkButtonProps) {
  return (
    <Round
      $dimmed={waiting}
      onPress={onPress}
      activeOpacity={0.7}
      hitSlop={4}
      accessibilityRole="button"
      accessibilityLabel="새 대화"
      accessibilityHint={waiting ? '담이가 답한 뒤에 시작할 수 있어요' : undefined}
    >
      <Ionicons name="create-outline" size={18} color={colorOf(waiting)} />
    </Round>
  );
}

interface HeadPillButtonProps {
  label: string;
  icon?: IoniconName;
  dimmed?: boolean;
  danger?: boolean;
  hint?: string;
  onPress: () => void;
}

export function HeadPillButton({
  label,
  icon,
  dimmed = false,
  danger = false,
  hint,
  onPress,
}: HeadPillButtonProps) {
  const color = colorOf(dimmed, danger);
  return (
    <Pill
      $dimmed={dimmed}
      $icon={icon !== undefined}
      onPress={onPress}
      activeOpacity={0.7}
      hitSlop={4}
      accessibilityRole="button"
      // 주지 않으면 아이콘 글꼴의 글자까지 이름에 섞인다.
      accessibilityLabel={label}
      accessibilityHint={hint}
    >
      {icon && <Ionicons name={icon} size={16} color={color} />}
      {/* 큰 글자에서 버튼이 화면 제목을 밀어내지 않게 한다. */}
      <PillLabel $color={color} maxFontSizeMultiplier={1.3}>
        {label}
      </PillLabel>
    </Pill>
  );
}
