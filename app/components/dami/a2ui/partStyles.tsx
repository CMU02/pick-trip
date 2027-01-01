import type { ReactNode } from 'react';
import { Text, type TextProps, View } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../../constants/colors';
import { WORD_WRAP } from '../../../constants/textWrap';
import { FONT } from '../../../constants/typography';
import { FLOATING_CARD_SHADOW, useDamiFloating, useFloatingShadow } from '../damiFloating';

// 담이 부품들이 함께 쓰는 카드 틀과 작은 머리 글씨(시안 "여행 날짜", "두 곳 비교").
// 테두리·모서리는 담이 채팅의 고정 장소 목록(PlaceList)과 맞춘다.

const Card = styled(View)`
  padding: 16px;
  gap: 12px;
  border-width: 1px;
  border-color: ${COLORS.lineCard};
  border-radius: 18px;
  background-color: ${COLORS.white};
`;

const FloatingCard = styled(View)`
  padding: 14px 16px;
  gap: 12px;
  border-radius: 20px;
  background-color: ${COLORS.white};
`;

// 지도 위에서는 테두리 대신 그림자로 띄운다.
export function PartCard({ children }: { children: ReactNode }) {
  const shadow = useFloatingShadow(FLOATING_CARD_SHADOW);
  return useDamiFloating() ? (
    <FloatingCard style={shadow}>{children}</FloatingCard>
  ) : (
    <Card>{children}</Card>
  );
}

export const PartCaption = styled(Text).attrs(WORD_WRAP)`
  font-family: ${FONT.regular};
  font-size: 12px;
  line-height: 17px;
  color: ${COLORS.ink500};
`;

export const PartTitle = styled(Text).attrs(WORD_WRAP)`
  font-family: ${FONT.semibold};
  font-size: 15px;
  line-height: 21px;
  color: ${COLORS.ink900};
`;

// 부품의 보조 글자색. 지도 위에서는 채팅보다 진하게 써서 막힌 글과 구분한다.
export const usePartSubColor = () => (useDamiFloating() ? COLORS.gray500 : COLORS.ink500);

const Hint = styled(Text).attrs(WORD_WRAP)`
  font-family: ${FONT.regular};
  font-size: 12px;
  line-height: 17px;
`;

export function PartHint({ style, ...props }: TextProps) {
  return <Hint {...props} style={[{ color: usePartSubColor() }, style]} />;
}
