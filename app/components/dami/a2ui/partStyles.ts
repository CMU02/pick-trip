import { Text, View } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../../constants/colors';
import { FONT } from '../../../constants/typography';

// 담이 부품들이 함께 쓰는 카드 틀과 작은 머리 글씨(시안 "여행 날짜", "두 곳 비교").
// 테두리·모서리는 담이 채팅의 고정 장소 목록(PlaceList)과 맞춘다.

export const PartCard = styled(View)`
  padding: 16px;
  gap: 12px;
  border-width: 1px;
  border-color: ${COLORS.lineCard};
  border-radius: 18px;
  background-color: ${COLORS.white};
`;

export const PartCaption = styled(Text)`
  font-family: ${FONT.regular};
  font-size: 12px;
  line-height: 17px;
  color: ${COLORS.ink500};
`;

export const PartTitle = styled(Text)`
  font-family: ${FONT.semibold};
  font-size: 15px;
  line-height: 21px;
  color: ${COLORS.ink900};
`;

export const PartHint = styled(Text)`
  font-family: ${FONT.regular};
  font-size: 12px;
  line-height: 17px;
  color: ${COLORS.ink500};
`;
