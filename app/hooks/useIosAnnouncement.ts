import { useIsFocused } from '@react-navigation/native';
import { useEffect, useRef } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

// accessibilityLiveRegion은 Android에서만 동작한다. 같은 자리의 글을 iOS에서는 직접 읽어 준다.
// Android에서는 live region이 이미 읽으므로 부르지 않는다. 앞에서 읽던 말은 끊지 않고 뒤에 잇는다.
export function announceOnIos(text: string) {
  if (Platform.OS !== 'ios') return;
  AccessibilityInfo.announceForAccessibilityWithOptions(text, { queue: true });
}

// 화면이 뜬 뒤로 글이 바뀌면 읽어 준다. 다른 탭에 가려진 동안에는 읽지 않는다.
// silent면 바뀐 것만 기억하고 읽지 않는다. 그 글은 나중에 silent가 풀려도 다시 읽지 않는다.
export function useIosAnnouncement(text: string | null, silent = false) {
  const focused = useIsFocused();
  const seen = useRef(text);
  useEffect(() => {
    if (seen.current === text) return;
    seen.current = text;
    if (text !== null && focused && !silent) announceOnIos(text);
  }, [text, focused, silent]);
}
