import { LinearGradient } from 'expo-linear-gradient';
import type { ReactNode } from 'react';
import { type LayoutChangeEvent, Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import { GLASS_FADE_COLORS, GLASS_FADE_LOCATIONS } from '../../constants/glass';
import { SCREEN_SIDE_PADDING } from '../../constants/layout';
import { LIQUID_GLASS } from '../../services/liquidGlass';
import { ITINERARY_GLASS_FADE, itineraryBarBottomPadding } from '../../utils/bottomInsetPadding';

interface ItineraryBottomBarProps {
  children: ReactNode;
  // gray: 회색 바탕 화면(저장한 일정). white: 일정 결과 시안 — 흰 바탕, 좌우 14px. 기본값은 gray.
  tone?: 'gray' | 'white';
  // 유리(white)일 때 바 전체 높이를 알린다. 화면이 스크롤 아래쪽 여백을 실제 높이로 잡는 데 쓴다.
  onHeightChange?: (height: number) => void;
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

// 유리(iOS 26 이상) 일정 결과: 흰 판을 걷고 바 전체에 아래로 진해지는 흰 그라데이션을 깐다.
// 시트 스크롤이 바 뒤로 비쳐 지나간다. 위 18px은 지금의 페이드 띠 자리다.
// 바깥 뷰는 box-none, 그라데이션은 none이라 버튼 밖(페이드 띠·버튼 사이·안전 영역)을 누르거나 끌면
// 뒤의 시트가 받는다.
const GlassBar = styled(View)`
  position: absolute;
  bottom: 0;
  left: 0;
  right: 0;
  padding-top: ${ITINERARY_GLASS_FADE}px;
  padding-horizontal: ${SCREEN_SIDE_PADDING}px;
`;

export function ItineraryBottomBar({
  children,
  tone = 'gray',
  onHeightChange,
}: ItineraryBottomBarProps) {
  const background = tone === 'white' ? COLORS.white : COLORS.gray50;
  const insets = useSafeAreaInsets();
  if (LIQUID_GLASS && tone === 'white') {
    const handleLayout = (e: LayoutChangeEvent) =>
      onHeightChange?.(Math.ceil(e.nativeEvent.layout.height));
    return (
      <GlassBar
        pointerEvents="box-none"
        style={{ paddingBottom: itineraryBarBottomPadding('white', insets.bottom, Platform.OS) }}
        onLayout={handleLayout}
      >
        <LinearGradient
          colors={GLASS_FADE_COLORS}
          locations={GLASS_FADE_LOCATIONS}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />
        {children}
      </GlassBar>
    );
  }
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
