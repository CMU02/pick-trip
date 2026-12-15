import type { ReactNode } from 'react';
import { Text, View } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import { APP_BAR_HEIGHT, SCREEN_SIDE_PADDING } from '../../constants/layout';
import { FONT } from '../../constants/typography';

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
  background-color: ${COLORS.white};
`;

const TitleRow = styled(View)`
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
  return (
    <Bar>
      <TitleRow style={hideTitle ? { opacity: 0 } : undefined} pointerEvents="none">
        <Title
          accessibilityRole="header"
          accessibilityLabel={count !== undefined ? `${title} ${count}곳` : title}
          numberOfLines={1}
        >
          {title}
        </Title>
        {count !== undefined && <Count importantForAccessibility="no">{count}</Count>}
      </TitleRow>
      {actions && <Actions>{actions}</Actions>}
    </Bar>
  );
}
