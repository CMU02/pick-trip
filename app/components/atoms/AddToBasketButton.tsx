import { Ionicons } from '@expo/vector-icons';
import { TouchableOpacity } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import { CONTENT_THEME } from '../../constants/contentTheme';

export const ADD_TO_BASKET_BUTTON_SIZE = 34;

interface AddToBasketButtonProps {
  added: boolean;
  onPress: () => void;
  // 버튼이 읽어 줄 장소 이름
  name: string;
  // 사진 위에 얹을 때는 반투명 흰 바탕을 쓴다.
  onPhoto?: boolean;
}

const Button = styled(TouchableOpacity)<{ $added: boolean; $onPhoto: boolean }>`
  width: ${ADD_TO_BASKET_BUTTON_SIZE}px;
  height: ${ADD_TO_BASKET_BUTTON_SIZE}px;
  border-radius: ${ADD_TO_BASKET_BUTTON_SIZE / 2}px;
  border-width: 1px;
  align-items: center;
  justify-content: center;
  background-color: ${({ $added, $onPhoto }) =>
    $added ? COLORS.coral500 : $onPhoto ? CONTENT_THEME.photoButtonBg : COLORS.white};
  border-color: ${({ $added, $onPhoto }) =>
    $added ? COLORS.coral500 : $onPhoto ? CONTENT_THEME.photoButtonBorder : COLORS.lineStrong};
`;

// 시안 .add-btn: 담기 전엔 +, 담은 뒤엔 브랜드색 바탕에 체크.
export function AddToBasketButton({
  added,
  onPress,
  name,
  onPhoto = false,
}: AddToBasketButtonProps) {
  return (
    <Button
      $added={added}
      $onPhoto={onPhoto}
      onPress={onPress}
      activeOpacity={0.7}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={`${name} 바구니에 담기`}
      accessibilityState={{ selected: added }}
    >
      <Ionicons
        name={added ? 'checkmark' : 'add'}
        size={18}
        color={added ? COLORS.white : COLORS.ink900}
      />
    </Button>
  );
}
