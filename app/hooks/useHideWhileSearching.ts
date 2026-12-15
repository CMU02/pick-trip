import { useAnimatedStyle, withDelay, withTiming } from 'react-native-reanimated';

// 앱 바 검색이 펼쳐질 때 그 뒤로 가려지는 제목·로고를 숨긴다.
// 접힐 때는 검색창이 줄어드는 동안 겹쳐 보이지 않도록 조금 늦게 나타난다.
export function useHideWhileSearching(hidden: boolean) {
  const style = useAnimatedStyle(() => ({
    opacity: hidden
      ? withTiming(0, { duration: 120 })
      : withDelay(180, withTiming(1, { duration: 200 })),
  }));
  const a11yProps = {
    accessibilityElementsHidden: hidden,
    importantForAccessibility: hidden ? ('no-hide-descendants' as const) : ('auto' as const),
  };
  return { style, a11yProps };
}
