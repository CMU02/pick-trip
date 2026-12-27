import styled from 'styled-components';
import { ActionButton, ActionLabel } from '../damiButtons';
import {
  FLOATING_BUTTON_SHADOW,
  FLOATING_PRIMARY_DISABLED,
  useDamiFloating,
  useFloatingShadow,
} from '../damiFloating';

interface PrimaryButtonPartProps {
  disabled: boolean;
  // 지난 답이라 바깥이 이미 흐리면 버튼 자체 흐림을 끈다(damiButtons)
  dimmedByParent?: boolean;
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

export function PrimaryButtonPart({
  disabled,
  dimmedByParent = false,
  onPress,
}: PrimaryButtonPartProps) {
  const floating = useDamiFloating();
  const shadow = useFloatingShadow(FLOATING_BUTTON_SHADOW);
  const faded = floating && disabled && !dimmedByParent;
  return (
    <PrimaryButton
      $primary
      disabled={disabled}
      $dimmedByParent={dimmedByParent || floating}
      style={[
        floating && [shadow, { height: 'auto', minHeight: 48, paddingVertical: 10 }],
        faded && {
          backgroundColor: FLOATING_PRIMARY_DISABLED,
          borderColor: FLOATING_PRIMARY_DISABLED,
        },
      ]}
      onPress={onPress}
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
    >
      <PrimaryLabel $primary>이 일정으로 만들기</PrimaryLabel>
    </PrimaryButton>
  );
}
