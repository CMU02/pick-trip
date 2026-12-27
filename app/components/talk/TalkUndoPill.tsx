import { useEffect, useRef } from 'react';
import { AccessibilityInfo, Text, TouchableOpacity, View } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import { SCREEN_SIDE_PADDING } from '../../constants/layout';
import { FONT } from '../../constants/typography';
import { announceOnIos } from '../../hooks/useIosAnnouncement';
import { undoVisibleMs } from './talkRules';

const REMOVED = '대화를 지웠어요';
const UNDO = '되돌리기';

const Slot = styled(View)`
  position: absolute;
  z-index: 20;
  left: ${SCREEN_SIDE_PADDING}px;
  right: ${SCREEN_SIDE_PADDING}px;
  align-items: center;
`;

const Pill = styled(View)`
  flex-direction: row;
  align-items: center;
  min-height: 44px;
  padding-left: 18px;
  border-radius: 22px;
  background-color: ${COLORS.coral600};
  shadow-color: #000;
  shadow-opacity: 0.22;
  shadow-radius: 12px;
  shadow-offset: 0px 8px;
  elevation: 6;
`;

const Message = styled(Text)`
  flex-shrink: 1;
  font-family: ${FONT.medium};
  font-size: 13.5px;
  line-height: 19px;
  color: ${COLORS.white};
`;

const UndoButton = styled(TouchableOpacity)`
  min-height: 44px;
  padding: 0 18px 0 14px;
  justify-content: center;
`;

const UndoLabel = styled(Text)`
  font-family: ${FONT.bold};
  font-size: 13.5px;
  line-height: 19px;
  color: ${COLORS.white};
`;

interface TalkUndoPillProps {
  bottom: number;
  onUndo: () => void;
  onDismiss: () => void;
}

// 대화를 지운 직후 잠깐 뜨는 되돌리기. 지울 때마다 새로 그려(key) 시간을 다시 재고 다시 읽게 한다.
export function TalkUndoPill({ bottom, onUndo, onDismiss }: TalkUndoPillProps) {
  const dismissRef = useRef(onDismiss);
  useEffect(() => {
    dismissRef.current = onDismiss;
  });
  useEffect(() => {
    announceOnIos(`${REMOVED}. 화면 아래에서 되돌릴 수 있어요`);
    let timer: ReturnType<typeof setTimeout> | undefined;
    let closed = false;
    AccessibilityInfo.isScreenReaderEnabled()
      .catch(() => false)
      .then((screenReader) => {
        if (closed) return;
        timer = setTimeout(() => dismissRef.current(), undoVisibleMs(screenReader));
      });
    return () => {
      closed = true;
      clearTimeout(timer);
    };
  }, []);

  return (
    <Slot style={{ bottom }} pointerEvents="box-none">
      <Pill>
        <Message accessibilityLiveRegion="polite">{REMOVED}</Message>
        <UndoButton
          onPress={onUndo}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel={`지운 대화 ${UNDO}`}
        >
          <UndoLabel>{UNDO}</UndoLabel>
        </UndoButton>
      </Pill>
    </Slot>
  );
}
