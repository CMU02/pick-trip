import { LinearGradient } from 'expo-linear-gradient';
import type { ReactNode } from 'react';
import { Platform, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import { SCREEN_SIDE_PADDING } from '../../constants/layout';
import { itineraryBarBottomPadding } from '../../utils/bottomInsetPadding';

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

// position: absolute + bottom: 0 인 자식은 부모 SafeAreaView의 padding-bottom을 무시한다(Yoga는
// 인셋이 있는 절대 배치에서 부모 테두리만 뺀다). 그래서 white는 홈 인디케이터·내비게이션 바 높이를
// 직접 더한다(시안 .home-indicator-wrap 34px). gray는 iOS에서 기존 고정 28px을 두고, Android에서는
// 3버튼 내비게이션 바 뒤로 버튼이 들어가지 않게 그 높이를 더한다.
const BottomBar = styled(View)<{ $tone: 'gray' | 'white'; $bottomInset: number }>`
  padding-horizontal: ${({ $tone }) => ($tone === 'white' ? SCREEN_SIDE_PADDING : 20)}px;
  padding-bottom: ${({ $tone, $bottomInset }) =>
    itineraryBarBottomPadding($tone, $bottomInset, Platform.OS)}px;
  background-color: ${({ $tone }) => ($tone === 'white' ? COLORS.white : COLORS.gray50)};
`;

export function ItineraryBottomBar({ children, tone = 'gray' }: ItineraryBottomBarProps) {
  const background = tone === 'white' ? COLORS.white : COLORS.gray50;
  const insets = useSafeAreaInsets();
  return (
    <BottomBarWrap>
      <FadeStrip
        colors={[tone === 'white' ? 'rgba(255, 255, 255, 0)' : 'transparent', background]}
      />
      <BottomBar $tone={tone} $bottomInset={insets.bottom}>
        {children}
      </BottomBar>
    </BottomBarWrap>
  );
}
