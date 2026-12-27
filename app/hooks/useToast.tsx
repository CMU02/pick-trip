import { useCallback, useEffect, useRef, useState } from 'react';
import { Text } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import styled from 'styled-components';
import { COLORS } from '../constants/colors';
import { FONT } from '../constants/typography';

// 시안 토스트의 표시 시간
const VISIBLE_MS = 2200;

// 앱 바 바로 아래 가운데에 잠깐 떴다 사라지는 코랄 알약 안내.
const Pill = styled(Animated.View)`
  position: absolute;
  align-self: center;
  z-index: 50;
  padding: 9px 16px;
  border-radius: 999px;
  background-color: ${COLORS.coral600};
  shadow-color: #000;
  shadow-opacity: 0.22;
  shadow-radius: 12px;
  shadow-offset: 0px 8px;
  elevation: 6;
`;

const Message = styled(Text)`
  font-family: ${FONT.medium};
  font-size: 12px;
  line-height: 16px;
  color: ${COLORS.white};
`;

interface ToastProps {
  message: string | null;
  top: number;
}

function Toast({ message, top }: ToastProps) {
  // 사라지는 동안에도 글자가 남아 있어야 해서 마지막 메시지를 따로 들고 있는다.
  const [lastMessage, setLastMessage] = useState(message);
  useEffect(() => {
    if (message) setLastMessage(message);
  }, [message]);

  const visible = message !== null;
  // 0(숨김)에서 시작해야 처음 뜰 때도 내려오며 나타난다.
  const progress = useSharedValue(0);
  useEffect(() => {
    progress.value = withTiming(visible ? 1 : 0, {
      duration: 220,
      easing: Easing.bezier(0.22, 1, 0.36, 1),
    });
  }, [visible, progress]);

  const style = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateY: (progress.value - 1) * 10 }],
  }));

  if (!lastMessage) return null;
  return (
    <Pill
      style={[{ top }, style]}
      pointerEvents="none"
      accessibilityLiveRegion="polite"
      accessibilityElementsHidden={!visible}
      importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'}
    >
      <Message>{lastMessage}</Message>
    </Pill>
  );
}

// 화면마다 토스트 하나를 둔다. top은 앱 바 아래 위치(상태바 높이 포함).
export function useToast(top: number) {
  const [message, setMessage] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const showToast = useCallback((next: string) => {
    if (timer.current) clearTimeout(timer.current);
    setMessage(next);
    timer.current = setTimeout(() => setMessage(null), VISIBLE_MS);
  }, []);

  return { showToast, toast: <Toast message={message} top={top} /> };
}
