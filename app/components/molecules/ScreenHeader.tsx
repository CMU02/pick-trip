import type { ReactNode } from 'react';
import { Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import { APP_BAR_HEIGHT, SCREEN_SIDE_PADDING } from '../../constants/layout';
import { FONT } from '../../constants/typography';
import { useHideWhileSearching } from '../../hooks/useHideWhileSearching';
import { LIQUID_GLASS } from '../../services/liquidGlass';

interface ScreenHeaderProps {
  title: string;
  // 제목 옆에 흐린 색으로 붙는 개수 (예: 바구니 5)
  count?: number;
  // 오른쪽 원형 버튼들
  actions?: ReactNode;
  // 헤더 검색이 펼쳐지면 제목을 숨긴다.
  hideTitle?: boolean;
}

// 탭 화면 상단 앱 바: 큰 제목 + 오른쪽 원형 버튼. 상태바 높이는 각 화면이 처리한다.
const Bar = styled(View)`
  height: ${APP_BAR_HEIGHT}px;
  flex-direction: row;
  align-items: center;
  padding-horizontal: ${SCREEN_SIDE_PADDING}px;
  /* 유리 화면에서는 본문 위에 떠서(FloatingAppBar) 뒤의 흰 그라데이션이 바탕을 대신한다. */
  background-color: ${LIQUID_GLASS ? 'transparent' : COLORS.white};
`;

const TitleRow = styled(Animated.View)`
  flex: 1;
  flex-direction: row;
  align-items: baseline;
  gap: 8px;
`;

const Title = styled(Text)`
  font-family: ${FONT.bold};
  font-size: 26px;
  line-height: 32px;
  letter-spacing: -0.4px;
  color: ${COLORS.black};
`;

const Count = styled(Title)`
  color: ${COLORS.ink500};
`;

const Actions = styled(View)`
  flex-direction: row;
  align-items: center;
  gap: 8px;
`;

export function ScreenHeader({ title, count, actions, hideTitle = false }: ScreenHeaderProps) {
  const { style: titleStyle, a11yProps } = useHideWhileSearching(hideTitle);
  return (
    // 유리일 때 앱 바의 빈 곳은 터치를 본문으로 넘겨 거기서 시작한 드래그로도 스크롤된다.
    <Bar pointerEvents={LIQUID_GLASS ? 'box-none' : undefined}>
      {/* 제목과 개수를 한 요소로 묶어 스크린리더가 "바구니 5곳"으로 한 번만 읽게 한다. */}
      <TitleRow
        style={titleStyle}
        pointerEvents="none"
        accessible={!hideTitle}
        accessibilityRole="header"
        accessibilityLabel={count !== undefined ? `${title} ${count}곳` : title}
        {...a11yProps}
      >
        <Title numberOfLines={1}>{title}</Title>
        {count !== undefined && <Count>{count}</Count>}
      </TitleRow>
      {actions && <Actions>{actions}</Actions>}
    </Bar>
  );
}
