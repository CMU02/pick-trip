import { Ionicons } from '@expo/vector-icons';
import { TouchableOpacity } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';

interface MapAddButtonProps {
  name: string;
  added: boolean;
  disabled: boolean;
  onPress: () => void;
}

const Button = styled(TouchableOpacity)<{ $added: boolean }>`
  width: 40px;
  height: 40px;
  border-radius: 20px;
  border-width: 1px;
  border-color: ${({ $added }) => ($added ? COLORS.coral500 : COLORS.lineStrong)};
  background-color: ${({ $added }) => ($added ? COLORS.coral500 : COLORS.white)};
  align-items: center;
  justify-content: center;
  opacity: ${({ disabled }) => (disabled ? 0.4 : 1)};
`;

export function MapAddButton({ name, added, disabled, onPress }: MapAddButtonProps) {
  return (
    <Button
      $added={added}
      disabled={disabled}
      onPress={onPress}
      activeOpacity={0.7}
      hitSlop={4}
      accessibilityRole="button"
      accessibilityLabel={`${name} ${added ? '바구니에서 빼기' : '바구니에 담기'}`}
      accessibilityState={{ selected: added, disabled }}
    >
      <Ionicons
        name={added ? 'checkmark' : 'add'}
        size={20}
        color={added ? COLORS.white : COLORS.black}
      />
    </Button>
  );
}
