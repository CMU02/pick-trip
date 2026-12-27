import { Text, TouchableOpacity } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import { FONT } from '../../constants/typography';
import { ActionButton, ActionLabel } from './damiButtons';
import {
  FLOATING_BUTTON_SHADOW,
  FLOATING_PRIMARY_DISABLED,
  useDamiFloating,
  useFloatingShadow,
} from './damiFloating';

interface DamiButtonProps {
  label: string;
  primary?: boolean;
  disabled?: boolean;
  // 여러 개 중 하나를 고르는 버튼일 때만 준다.
  selected?: boolean;
  // 지난 답이라 바깥이 이미 흐리면 버튼 자체 흐림을 끈다(damiButtons)
  dimmedByParent?: boolean;
  accessibilityLabel?: string;
  onPress: () => void;
}

const FloatingButton = styled(TouchableOpacity)<{ $primary: boolean; $dimmed: boolean }>`
  min-height: 42px;
  padding: 8px 17px;
  border-radius: 21px;
  align-items: center;
  justify-content: center;
  border-width: ${({ $primary }) => ($primary ? 0 : 1)}px;
  border-color: ${COLORS.line};
  background-color: ${({ $primary, $dimmed }) =>
    $primary ? ($dimmed ? FLOATING_PRIMARY_DISABLED : COLORS.coral500) : COLORS.white};
`;

const FloatingLabel = styled(Text)<{ $primary: boolean; $dimmed: boolean }>`
  text-align: center;
  font-family: ${FONT.semibold};
  font-size: 13.5px;
  line-height: 18px;
  color: ${({ $primary, $dimmed }) =>
    $primary ? COLORS.white : $dimmed ? COLORS.ink500 : COLORS.ink900};
`;

// 담이 답에 딸린 버튼. 채팅에서는 테두리 알약, 지도 위에서는 떠 있는 흰 알약이다.
export function DamiButton({
  label,
  primary = false,
  disabled = false,
  selected,
  dimmedByParent = false,
  accessibilityLabel,
  onPress,
}: DamiButtonProps) {
  const floating = useDamiFloating();
  const shadow = useFloatingShadow(FLOATING_BUTTON_SHADOW);
  const pressProps = {
    disabled,
    onPress,
    activeOpacity: 0.8,
    hitSlop: 2,
    accessibilityRole: 'button' as const,
    accessibilityLabel,
    accessibilityState: { disabled, ...(selected === undefined ? null : { selected }) },
  };
  if (!floating) {
    return (
      <ActionButton
        {...pressProps}
        $primary={primary}
        $dimmedByParent={dimmedByParent}
        // 큰 글자나 좁은 화면에서 글이 잘리지 않고 버튼이 늘어나게 한다. 보통 글자에서는 40px 그대로다.
        style={{ height: 'auto', minHeight: 40, paddingVertical: 8 }}
      >
        <ActionLabel $primary={primary} style={{ textAlign: 'center' }}>
          {label}
        </ActionLabel>
      </ActionButton>
    );
  }
  const dimmed = disabled && !dimmedByParent;
  return (
    <FloatingButton {...pressProps} $primary={primary} $dimmed={dimmed} style={shadow}>
      <FloatingLabel $primary={primary} $dimmed={dimmed}>
        {label}
      </FloatingLabel>
    </FloatingButton>
  );
}
