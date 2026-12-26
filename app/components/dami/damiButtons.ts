import { Text, TouchableOpacity, View } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import { FONT } from '../../constants/typography';

// 담이 채팅과 담이 부품이 함께 쓰는 버튼·제안 칩 스타일이다.
// 막힌 버튼은 흐리게 그린다. 다만 지난 답 부품처럼 바깥이 이미 통째로 흐린 자리에서는
// $dimmedByParent로 버튼 자체 흐림을 꺼서 투명도가 겹쳐 곱해지지 않게 한다.

// 버튼이 없는 빈 곳의 누름은 뒤로 넘긴다. 지도 위에서는 그 자리로 지도를 옮길 수 있어야 한다.
export const ActionRow = styled(View).attrs({ pointerEvents: 'box-none' })`
  flex-direction: row;
  flex-wrap: wrap;
  gap: 8px;
`;

// 담기·일정 만들기 같은 주요 버튼. 주 버튼(모두 담기·다시 보내기)만 브랜드 색으로 강조한다.
export const ActionButton = styled(TouchableOpacity)<{
  $primary?: boolean;
  $dimmedByParent?: boolean;
}>`
  height: 40px;
  padding-horizontal: 16px;
  border-radius: 20px;
  justify-content: center;
  border-width: 1px;
  border-color: ${({ $primary }) => ($primary ? COLORS.coral500 : COLORS.lineStrong)};
  background-color: ${({ $primary }) => ($primary ? COLORS.coral500 : COLORS.white)};
  opacity: ${({ disabled, $dimmedByParent }) => (disabled && !$dimmedByParent ? 0.4 : 1)};
`;

export const ActionLabel = styled(Text)<{ $primary?: boolean }>`
  font-family: ${FONT.semibold};
  font-size: 13px;
  color: ${({ $primary }) => ($primary ? COLORS.white : COLORS.ink900)};
`;

// 담이가 이어서 말해 보라고 건네는 문장. 주요 버튼보다 작은 연회색 알약이다.
export const SuggestionRow = styled(View)`
  flex-direction: row;
  flex-wrap: wrap;
  gap: 6px;
`;

export const SuggestionButton = styled(TouchableOpacity)<{ $dimmedByParent?: boolean }>`
  height: 32px;
  padding-horizontal: 12px;
  border-radius: 16px;
  justify-content: center;
  background-color: ${COLORS.bgSoft};
  opacity: ${({ disabled, $dimmedByParent }) => (disabled && !$dimmedByParent ? 0.4 : 1)};
`;

export const SuggestionLabel = styled(Text)`
  font-family: ${FONT.medium};
  font-size: 12px;
  color: ${COLORS.ink700};
`;
