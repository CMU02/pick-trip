import { Ionicons } from '@expo/vector-icons';
import { TouchableOpacity } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import type { IoniconName } from '../../types/icon';

interface CircleIconButtonProps {
  icon: IoniconName;
  accessibilityLabel: string;
  onPress: () => void;
  size?: number;
  iconSize?: number;
  // 켜진 상태(찜 등)면 브랜드색 바탕에 흰 아이콘. 켜고 끄는 버튼만 넘긴다.
  active?: boolean;
  // photo: 사진 위 반투명 바탕 + 진한 테두리(시안 .circle-btn), solid: 흰 바탕 + 옅은 테두리(하단 바)
  variant?: 'photo' | 'solid';
}

// 콘텐츠 상세의 원형 버튼. 공용 RoundIconButton(앱 바용)은 켜짐 상태·크기를 받지 않아서 따로 둔다.
const Button = styled(TouchableOpacity)<{
  $size: number;
  $active: boolean;
  $variant: 'photo' | 'solid';
}>`
  width: ${({ $size }) => $size}px;
  height: ${({ $size }) => $size}px;
  border-radius: ${({ $size }) => $size / 2}px;
  border-width: 1px;
  align-items: center;
  justify-content: center;
  background-color: ${({ $active, $variant }) =>
    $active ? COLORS.coral500 : $variant === 'photo' ? COLORS.roundButtonBg : COLORS.white};
  border-color: ${({ $active, $variant }) =>
    $active
      ? COLORS.coral500
      : $variant === 'photo'
        ? COLORS.roundButtonBorder
        : COLORS.lineStrong};
`;

export function CircleIconButton({
  icon,
  accessibilityLabel,
  onPress,
  size = 40,
  iconSize = 19,
  active,
  variant = 'photo',
}: CircleIconButtonProps) {
  return (
    <Button
      $size={size}
      $active={active === true}
      $variant={variant}
      onPress={onPress}
      activeOpacity={0.7}
      hitSlop={4}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={active === undefined ? undefined : { selected: active }}
    >
      <Ionicons name={icon} size={iconSize} color={active ? COLORS.white : COLORS.black} />
    </Button>
  );
}
