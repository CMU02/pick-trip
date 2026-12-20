import { useEffect, useState } from 'react';
import { Keyboard, type KeyboardEvent, LayoutAnimation, Platform } from 'react-native';
import { keyboardLayoutAnimation } from '../utils/keyboardAnimation';

// 키보드 높이에 따라 바뀌는 배치를 키보드와 같은 시간·곡선으로 움직인다.
function animateWithKeyboard(event: KeyboardEvent) {
  const config = keyboardLayoutAnimation(event.duration, event.easing);
  if (config) LayoutAnimation.configureNext(config);
}

// 떠 있는 키보드 높이(숨김이면 0). 유리 화면은 KeyboardAvoidingView 대신 이 값으로 입력창을 직접 올린다.
// iOS는 올라오기 시작할 때(Will), Android는 Will 이벤트가 없어 다 올라온 뒤(Did) 바뀐다.
// enabled가 false면 키보드를 듣지 않고 0을 돌려준다. 이 값을 쓰지 않는 화면·기기에서 다시 그리지 않게 한다.
export function useKeyboardHeight(enabled = true): number {
  const [height, setHeight] = useState(0);

  useEffect(() => {
    if (!enabled) {
      setHeight(0);
      return;
    }
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const show = Keyboard.addListener(showEvent, (event) => {
      animateWithKeyboard(event);
      setHeight(event.endCoordinates.height);
    });
    const hide = Keyboard.addListener(hideEvent, (event) => {
      animateWithKeyboard(event);
      setHeight(0);
    });
    return () => {
      show.remove();
      hide.remove();
    };
  }, [enabled]);

  return height;
}
