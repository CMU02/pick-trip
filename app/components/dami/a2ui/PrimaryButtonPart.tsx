import styled from 'styled-components';
import { ActionButton, ActionLabel } from '../damiButtons';

interface PrimaryButtonPartProps {
  disabled: boolean;
  onPress: () => void;
}

// 다음 단계로 넘어가는 주버튼. 의도는 일정 만들기 하나뿐이라 문구는 앱이 고정한다.
const PrimaryButton = styled(ActionButton)`
  height: 48px;
  border-radius: 24px;
  align-items: center;
`;

const PrimaryLabel = styled(ActionLabel)`
  font-size: 15px;
`;

export function PrimaryButtonPart({ disabled, onPress }: PrimaryButtonPartProps) {
  return (
    <PrimaryButton
      $primary
      disabled={disabled}
      onPress={onPress}
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
    >
      <PrimaryLabel $primary>이 일정으로 만들기</PrimaryLabel>
    </PrimaryButton>
  );
}
