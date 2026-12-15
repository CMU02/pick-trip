import { LinearGradient } from 'expo-linear-gradient';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import { SCREEN_SIDE_PADDING } from '../../constants/layout';

interface ItineraryBottomBarProps {
  children: ReactNode;
  // gray: 회색 바탕 화면(저장한 일정). white: 일정 결과 시안 — 흰 바탕, 좌우 14px. 기본값은 gray.
  tone?: 'gray' | 'white';
}

// 하단 고정 바 위에 18px 페이드 스트립을 얹어, 스크롤되는 카드가 불투명 바 경계에서
// 뚝 끊기지 않고 배경색으로 자연스럽게 녹아들게 한다(BasketRefineContent과 동일 패턴).
// 높이는 FadeStrip 18 + BottomBar 82 = 100px라, 위 ScrollView는 paddingBottom 100을 준다.
const BottomBarWrap = styled(View)`
  position: absolute;
  bottom: 0;
  left: 0;
  right: 0;
`;

const FadeStrip = styled(LinearGradient)`
  height: 18px;
`;

const BottomBar = styled(View)<{ $tone: 'gray' | 'white' }>`
  padding-horizontal: ${({ $tone }) => ($tone === 'white' ? SCREEN_SIDE_PADDING : 20)}px;
  padding-bottom: ${({ $tone }) => ($tone === 'white' ? 8 : 28)}px;
  background-color: ${({ $tone }) => ($tone === 'white' ? COLORS.white : COLORS.gray50)};
`;

export function ItineraryBottomBar({ children, tone = 'gray' }: ItineraryBottomBarProps) {
  const background = tone === 'white' ? COLORS.white : COLORS.gray50;
  return (
    <BottomBarWrap>
      <FadeStrip
        colors={[tone === 'white' ? 'rgba(255, 255, 255, 0)' : 'transparent', background]}
      />
      <BottomBar $tone={tone}>{children}</BottomBar>
    </BottomBarWrap>
  );
}
