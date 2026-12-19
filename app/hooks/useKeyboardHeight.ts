import { useEffect, useState } from 'react';
import { Keyboard, Platform } from 'react-native';

// 떠 있는 키보드 높이(숨김이면 0). 유리 화면은 KeyboardAvoidingView 대신 이 값으로 입력창을 직접 올린다.
// iOS는 올라오기 시작할 때(Will), Android는 Will 이벤트가 없어 다 올라온 뒤(Did) 바뀐다.
export function useKeyboardHeight(): number {
  const [height, setHeight] = useState(0);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const show = Keyboard.addListener(showEvent, (event) => setHeight(event.endCoordinates.height));
    const hide = Keyboard.addListener(hideEvent, () => setHeight(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  return height;
}
