import { Text, TouchableOpacity } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../../constants/colors';
import { WORD_WRAP } from '../../../constants/textWrap';
import { FONT } from '../../../constants/typography';
import { SuggestionButton } from '../damiButtons';
import { FLOATING_BUTTON_SHADOW, useDamiFloating, useFloatingShadow } from '../damiFloating';

interface AskDamiPartProps {
  question: string;
  disabled: boolean;
  // 지난 답이라 바깥이 이미 흐리면 버튼 자체 흐림을 끈다(damiButtons)
  dimmedByParent?: boolean;
  onAsk: () => void;
}

// 제안 칩과 같은 알약이지만, 담이에게 다시 묻는 버튼이라 브랜드 색으로 구분한다(시안).
// 묻기 문장은 30자까지 와서 한 줄을 넘을 수 있다. 자르지 않고 줄을 바꿔 알약이 늘어나게 한다.
const AskButton = styled(SuggestionButton)`
  align-self: flex-start;
  height: auto;
  min-height: 32px;
  padding-vertical: 6px;
  flex-direction: row;
  align-items: center;
  gap: 6px;
  border-width: 1px;
  border-color: ${COLORS.coral100};
  background-color: ${COLORS.coral50};
`;

const AskHead = styled(Text)`
  font-family: ${FONT.regular};
  font-size: 11px;
  color: ${COLORS.coral500};
`;

const AskQuestion = styled(Text).attrs(WORD_WRAP)`
  flex-shrink: 1;
  font-family: ${FONT.semibold};
  font-size: 12px;
  color: ${COLORS.coral500};
`;

// 지도 위에서는 흰 알약으로 띄운다.
const FloatingAsk = styled(TouchableOpacity)`
  align-self: flex-start;
  min-height: 40px;
  padding: 8px 15px;
  border-radius: 20px;
  border-width: 1px;
  border-color: ${COLORS.coral100};
  justify-content: center;
  background-color: ${COLORS.white};
`;

const FloatingQuestion = styled(Text).attrs(WORD_WRAP)<{ $dimmed: boolean }>`
  font-family: ${FONT.medium};
  font-size: 13.5px;
  line-height: 19px;
  color: ${({ $dimmed }) => ($dimmed ? COLORS.coral300 : COLORS.coral700)};
`;

export function AskDamiPart({
  question,
  disabled,
  dimmedByParent = false,
  onAsk,
}: AskDamiPartProps) {
  const floating = useDamiFloating();
  const shadow = useFloatingShadow(FLOATING_BUTTON_SHADOW);
  const pressProps = {
    disabled,
    onPress: onAsk,
    activeOpacity: 0.8,
    accessibilityRole: 'button' as const,
    accessibilityLabel: `담이에게 ${question}`,
    accessibilityState: { disabled },
  };
  if (floating) {
    return (
      <FloatingAsk {...pressProps} hitSlop={2} style={shadow}>
        <FloatingQuestion $dimmed={disabled && !dimmedByParent}>{question}</FloatingQuestion>
      </FloatingAsk>
    );
  }
  return (
    <AskButton {...pressProps} $dimmedByParent={dimmedByParent}>
      <AskHead>담이에게</AskHead>
      <AskQuestion>{question}</AskQuestion>
    </AskButton>
  );
}
