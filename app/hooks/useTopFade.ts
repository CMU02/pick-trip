import { useCallback, useEffect, useMemo, useRef } from 'react';
import type { NativeScrollEvent, NativeSyntheticEvent, ScrollViewProps } from 'react-native';
import { type SharedValue, useSharedValue } from 'react-native-reanimated';
import { LIQUID_GLASS } from '../services/liquidGlass';
import { isScrolledUnderBar } from '../utils/glassLayout';

export type TopFadeScrollProps = Pick<
  ScrollViewProps,
  'onScroll' | 'onScrollEndDrag' | 'onMomentumScrollEnd' | 'scrollEventThrottle'
>;

interface TopFade {
  // FloatingAppBar에 넘긴다.
  scrolled: SharedValue<boolean>;
  // 본문 ScrollView·FlatList에 펼쳐 넣는다. 유리가 아니면 흐림이 없어서 비어 있다.
  scrollProps: TopFadeScrollProps | undefined;
}

// 본문을 내렸을 때만 앱 바 뒤의 흰 흐림을 켠다. 화면을 다시 그리지 않도록 state 대신 shared value에 둔다.
// resetKey는 본문 스크롤이 새로 만들어져 맨 위에서 다시 시작할 때 바뀌는 값이다.
export function useTopFade(resetKey?: unknown): TopFade {
  const scrolled = useSharedValue(false);
  const last = useRef(false);

  const update = useCallback(
    (next: boolean) => {
      if (last.current === next) return;
      last.current = next;
      scrolled.value = next;
    },
    [scrolled],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: resetKey가 바뀔 때마다 맨 위로 되돌린다
  useEffect(() => update(false), [resetKey, update]);

  const scrollProps = useMemo(() => {
    if (!LIQUID_GLASS) return undefined;
    const handleScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) =>
      update(isScrolledUnderBar(event.nativeEvent.contentOffset.y));
    return {
      onScroll: handleScroll,
      // onScroll은 간격을 두고 와서 멈춘 자리를 놓칠 수 있다. 끝날 때 한 번 더 맞춘다.
      onScrollEndDrag: handleScroll,
      onMomentumScrollEnd: handleScroll,
      scrollEventThrottle: 16,
    };
  }, [update]);

  return { scrolled, scrollProps };
}
