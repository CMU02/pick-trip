import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import { SCREEN_SIDE_PADDING } from '../../constants/layout';
import { FONT } from '../../constants/typography';
import { PanelHandle } from './PanelHandle';

interface MapChatSheetProps {
  onShrink: () => void;
  children: ReactNode;
}

const Sheet = styled(View)`
  flex: 1;
`;

const Head = styled(View)`
  flex-direction: row;
  align-items: center;
  gap: 8px;
  padding: 0 ${SCREEN_SIDE_PADDING}px;
`;

const Title = styled(Text)`
  flex: 1;
  font-family: ${FONT.semibold};
  font-size: 16px;
  line-height: 22px;
  color: ${COLORS.ink900};
`;

const MapButton = styled(TouchableOpacity)`
  min-height: 36px;
  padding: 7px 13px 7px 10px;
  border-radius: 18px;
  border-width: 1px;
  border-color: ${COLORS.lineStrong};
  flex-direction: row;
  align-items: center;
  gap: 5px;
`;

const MapButtonLabel = styled(Text)`
  font-family: ${FONT.semibold};
  font-size: 13px;
  color: ${COLORS.ink900};
`;

// 지도 홈에서 대화 전체를 크게 볼 때의 머리와 자리. 바탕은 입력창·탭 바 뒤까지 이어져야 해서 화면이 깐다.
export function MapChatSheet({ onShrink, children }: MapChatSheetProps) {
  return (
    <Sheet>
      <PanelHandle
        accessibilityLabel="대화 줄이고 지도 보기"
        onPress={onShrink}
        onDragDown={onShrink}
      />
      <Head>
        <Title accessibilityRole="header">담이와 나눈 대화</Title>
        <MapButton onPress={onShrink} activeOpacity={0.7} hitSlop={4} accessibilityRole="button">
          <Ionicons name="location-outline" size={16} color={COLORS.ink900} />
          <MapButtonLabel>지도 보기</MapButtonLabel>
        </MapButton>
      </Head>
      {children}
    </Sheet>
  );
}
