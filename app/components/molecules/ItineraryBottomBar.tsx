import { LinearGradient } from 'expo-linear-gradient';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';

interface ItineraryBottomBarProps {
  children: ReactNode;
}

// 하단 고정 바 위에 18px 페이드 스트립을 얹어, 스크롤되는 카드가 불투명 바 경계에서
// 뚝 끊기지 않고 배경색으로 자연스럽게 녹아들게 한다(PrioritySelectScreen과 동일 패턴).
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

const BottomBar = styled(View)`
  padding-horizontal: 20px;
  padding-bottom: 28px;
  background-color: ${COLORS.gray50};
`;

export function ItineraryBottomBar({ children }: ItineraryBottomBarProps) {
  return (
    <BottomBarWrap>
      <FadeStrip colors={['transparent', COLORS.gray50]} />
      <BottomBar>{children}</BottomBar>
    </BottomBarWrap>
  );
}
