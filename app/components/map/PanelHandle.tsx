import { useMemo } from 'react';
import { PanResponder, TouchableOpacity, View } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';

interface PanelHandleProps {
  accessibilityLabel: string;
  onPress: () => void;
  onDragDown: () => void;
}

// 이만큼 끌어내려야 줄인다. 누르다 살짝 흔들린 것은 누름으로 본다.
const DRAG_START = 6;
const DRAG_DISTANCE = 24;

const Touch = styled(TouchableOpacity)`
  height: 24px;
  align-items: center;
  justify-content: center;
`;

const Bar = styled(View)`
  width: 36px;
  height: 4px;
  border-radius: 2px;
  background-color: ${COLORS.lineStrong};
`;

// 전체 대화 창의 손잡이. 끌 수 없는 사용자를 위해 누르기로도 줄인다.
export function PanelHandle({ accessibilityLabel, onPress, onDragDown }: PanelHandleProps) {
  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_event, { dy }) => Math.abs(dy) > DRAG_START,
        onMoveShouldSetPanResponderCapture: (_event, { dy }) => Math.abs(dy) > DRAG_START,
        onPanResponderRelease: (_event, { dy }) => {
          if (dy > DRAG_DISTANCE) onDragDown();
        },
      }),
    [onDragDown],
  );
  return (
    <View {...pan.panHandlers}>
      <Touch
        onPress={onPress}
        activeOpacity={0.6}
        hitSlop={{ top: 12, bottom: 4, left: 24, right: 24 }}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
      >
        <Bar />
      </Touch>
    </View>
  );
}
