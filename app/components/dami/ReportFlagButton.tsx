import { Ionicons } from '@expo/vector-icons';
import { type StyleProp, TouchableOpacity, type ViewStyle } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import { FLOATING_BUTTON_SHADOW } from './damiFloating';
import { RaisedView } from './Entrance';

// 누르는 영역. 말풍선 옆에서 이만큼 자리를 차지한다.
export const REPORT_FLAG_SIZE = 44;

interface ReportFlagButtonProps {
  reported: boolean;
  // 읽어 주는 이름. 신고한 뒤에는 reportedLabel로 바뀐다.
  label?: string;
  reportedLabel?: string;
  // 지도 위에서는 지도 그림과 섞이지 않게 흰 바탕을 깐다.
  floating?: boolean;
  style?: StyleProp<ViewStyle>;
  onPress: () => void;
}

const Button = styled(TouchableOpacity)`
  flex-shrink: 0;
  width: ${REPORT_FLAG_SIZE}px;
  height: ${REPORT_FLAG_SIZE}px;
  align-items: center;
  justify-content: center;
`;

const Circle = styled(RaisedView)`
  width: 32px;
  height: 32px;
  border-radius: 16px;
  align-items: center;
  justify-content: center;
  background-color: ${COLORS.white};
`;

// AI가 쓴 글을 신고하는 깃발. 신고하면 코랄로 채워진다.
export function ReportFlagButton({
  reported,
  label = '이 답 신고하기',
  reportedLabel = '신고한 답',
  floating = false,
  style,
  onPress,
}: ReportFlagButtonProps) {
  const icon = (
    <Ionicons
      name={reported ? 'flag' : 'flag-outline'}
      size={18}
      color={reported ? COLORS.coral600 : COLORS.roundButtonBorder}
    />
  );
  return (
    <Button
      style={style}
      onPress={onPress}
      activeOpacity={0.6}
      accessibilityRole="button"
      accessibilityLabel={reported ? reportedLabel : label}
    >
      {floating ? <Circle shadow={FLOATING_BUTTON_SHADOW}>{icon}</Circle> : icon}
    </Button>
  );
}
