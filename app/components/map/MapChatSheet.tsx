import type { ReactNode } from 'react';
import { Text, View } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import { SCREEN_SIDE_PADDING } from '../../constants/layout';
import { FONT } from '../../constants/typography';
import { HeadPillButton, NewTalkButton } from '../dami/TalkHeadButtons';
import { PanelHandle } from './PanelHandle';

interface MapChatSheetProps {
  onShrink: () => void;
  // 담이가 답하는 중
  waiting: boolean;
  onNewChat: () => void;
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

// 지도 홈에서 대화 전체를 크게 볼 때의 머리와 자리. 바탕은 입력창·탭 바 뒤까지 이어져야 해서 화면이 깐다.
export function MapChatSheet({ onShrink, waiting, onNewChat, children }: MapChatSheetProps) {
  return (
    <Sheet>
      <PanelHandle
        accessibilityLabel="대화 줄이고 지도 보기"
        onPress={onShrink}
        onDragDown={onShrink}
      />
      <Head>
        <Title accessibilityRole="header">담이와 나눈 대화</Title>
        <NewTalkButton waiting={waiting} onPress={onNewChat} />
        <HeadPillButton label="지도 보기" icon="location-outline" onPress={onShrink} />
      </Head>
      {children}
    </Sheet>
  );
}
