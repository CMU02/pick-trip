import { useEffect, useState } from 'react';
import { Keyboard, Platform } from 'react-native';

// 키보드가 떠 있는지. iOS는 올라오기 시작할 때(Will), Android는 Will 이벤트가 없어 다 올라온 뒤(Did) 바뀐다.
export function useKeyboardVisible(): boolean {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const show = Keyboard.addListener(showEvent, () => setVisible(true));
    const hide = Keyboard.addListener(hideEvent, () => setVisible(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  return visible;
}
