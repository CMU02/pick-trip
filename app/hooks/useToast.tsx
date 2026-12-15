import { useCallback, useEffect, useRef, useState } from 'react';
import { Text } from 'react-native';
import Animated, { Easing, useAnimatedStyle, withTiming } from 'react-native-reanimated';
import styled from 'styled-components';
import { COLORS } from '../constants/colors';
import { FONT } from '../constants/typography';

const VISIBLE_MS = 1800;

// 앱 바 바로 아래 가운데에 잠깐 떴다 사라지는 검은 알약 안내.
const Pill = styled(Animated.View)`
  position: absolute;
  align-self: center;
  z-index: 50;
  padding: 9px 16px;
  border-radius: 999px;
  background-color: ${COLORS.black};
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
  const style = useAnimatedStyle(() => ({
    opacity: withTiming(visible ? 1 : 0, { duration: 200 }),
    transform: [
      {
        translateY: withTiming(visible ? 0 : -10, {
          duration: 220,
          easing: Easing.bezier(0.22, 1, 0.36, 1),
        }),
      },
    ],
  }));

  if (!lastMessage) return null;
  return (
    <Pill style={[{ top }, style]} pointerEvents="none" accessibilityLiveRegion="polite">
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
