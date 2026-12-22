import { Ionicons } from '@expo/vector-icons';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import { ROUND_ICON_BUTTON_SIZE } from '../../constants/layout';
import { LIQUID_GLASS } from '../../services/liquidGlass';
import type { IoniconName } from '../../types/icon';
import { FeedbackPressable } from './FeedbackPressable';
import { GlassPressable } from './GlassPressable';

export { ROUND_ICON_BUTTON_SIZE };

interface RoundIconButtonProps {
  icon: IoniconName;
  accessibilityLabel: string;
  onPress: () => void;
  iconSize?: number;
}

// 앱 바 오른쪽의 원형 버튼. 사진·지도 위에 올라가도 읽히도록 반투명 흰 바탕에 진한 테두리를 쓴다.
const Button = styled(FeedbackPressable)`
  width: ${ROUND_ICON_BUTTON_SIZE}px;
  height: ${ROUND_ICON_BUTTON_SIZE}px;
  border-radius: ${ROUND_ICON_BUTTON_SIZE / 2}px;
  border-width: 1px;
  border-color: ${COLORS.roundButtonBorder};
  background-color: ${COLORS.roundButtonBg};
  align-items: center;
  justify-content: center;
`;

// iOS 26+ 유리 원형 버튼의 표면 배치. 앱 바의 다른 유리 원형 요소(SharingIndicator 등)도 같이 쓴다.
export const GLASS_SURFACE = {
  width: ROUND_ICON_BUTTON_SIZE,
  height: ROUND_ICON_BUTTON_SIZE,
  alignItems: 'center',
  justifyContent: 'center',
} as const;

export function RoundIconButton({
  icon,
  accessibilityLabel,
  onPress,
  iconSize = 19,
}: RoundIconButtonProps) {
  if (LIQUID_GLASS) {
    // 유리는 시스템이 가장자리 하이라이트를 그리므로 진한 테두리를 쓰지 않는다.
    return (
      <GlassPressable
        radius={ROUND_ICON_BUTTON_SIZE / 2}
        style={GLASS_SURFACE}
        fallbackStyle={null}
        fallbackActiveOpacity={0.7}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        hitSlop={4}
      >
        <Ionicons name={icon} size={iconSize} color={COLORS.black} />
      </GlassPressable>
    );
  }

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
