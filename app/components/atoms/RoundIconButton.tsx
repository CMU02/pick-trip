import { Ionicons } from '@expo/vector-icons';
import { TouchableOpacity } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import type { IoniconName } from '../../types/icon';

export const ROUND_ICON_BUTTON_SIZE = 40;

interface RoundIconButtonProps {
  icon: IoniconName;
  accessibilityLabel: string;
  onPress: () => void;
  iconSize?: number;
}

// 앱 바 오른쪽의 원형 버튼. 사진·지도 위에 올라가도 읽히도록 반투명 흰 바탕에 진한 테두리를 쓴다.
const Button = styled(TouchableOpacity)`
  width: ${ROUND_ICON_BUTTON_SIZE}px;
  height: ${ROUND_ICON_BUTTON_SIZE}px;
  border-radius: ${ROUND_ICON_BUTTON_SIZE / 2}px;
  border-width: 1px;
  border-color: ${COLORS.roundButtonBorder};
  background-color: ${COLORS.roundButtonBg};
  align-items: center;
  justify-content: center;
`;

export function RoundIconButton({
  icon,
  accessibilityLabel,
  onPress,
  iconSize = 19,
}: RoundIconButtonProps) {
  return (
    <Button
      onPress={onPress}
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      hitSlop={4}
    >
      <Ionicons name={icon} size={iconSize} color={COLORS.black} />
    </Button>
  );
}
