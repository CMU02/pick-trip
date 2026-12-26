import { type ReactNode, useEffect, useRef, useState } from 'react';
import {
  Platform,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { passThroughHitSlop } from '../../utils/passThroughHitSlop';

interface PassThroughScrollProps {
  accessibilityLabel: string;
  // 새 말이 붙을 때마다 바뀌는 값. 넘칠 때 새 말이 보이게 끝으로 옮긴다. 없으면 처음부터 보여 준다.
  followKey?: string;
  children: ReactNode;
}

// 넘칠 때 위아래에서 그림자가 잘리지 않을 만큼. 바깥 간격은 그대로 두려고 같은 만큼 당긴다.
const SHADOW_ROOM = 8;

const styles = StyleSheet.create({
  scroll: { flexGrow: 0, flexShrink: 1, marginVertical: -SHADOW_ROOM },
  fits: { overflow: 'visible' },
  content: { gap: 10, paddingVertical: SHADOW_ROOM, pointerEvents: 'box-none' },
  bleed: { position: 'absolute', left: 0, bottom: -1, width: 1, height: 1 },
});

// 지도 위에 띄운 말풍선 묶음. 다 들어가면 빈 곳의 터치가 지도로 지나가고, 넘칠 때만 스크롤된다.
// 부품이 고르던 값을 잃지 않도록 두 경우에 같은 ScrollView를 쓰고 속성만 바꾼다.
export function PassThroughScroll({
  accessibilityLabel,
  followKey,
  children,
}: PassThroughScrollProps) {
  const scrollRef = useRef<ScrollViewInstance>(null);
  const { width: windowWidth } = useWindowDimensions();
  const [contentHeight, setContentHeight] = useState(0);
  const [viewHeight, setViewHeight] = useState(0);
  const overflows = viewHeight > 0 && contentHeight - viewHeight > 1;

  // 사용자가 직접 넘겨 보면 새 말이 붙을 때까지 그 자리를 지킨다.
  const followRef = useRef({ key: followKey, following: followKey !== undefined });
  // biome-ignore lint/correctness/useExhaustiveDependencies: 높이가 바뀔 때마다 끝을 다시 맞춘다
  useEffect(() => {
    if (followRef.current.key !== followKey)
      followRef.current = { key: followKey, following: true };
    if (!overflows) scrollRef.current?.scrollTo({ y: 0, animated: false });
    else if (followRef.current.following) scrollRef.current?.scrollToEnd({ animated: false });
  }, [followKey, overflows, contentHeight, viewHeight]);

  return (
    <ScrollView
      ref={scrollRef}
      accessibilityLabel={accessibilityLabel}
      style={[styles.scroll, !overflows && styles.fits]}
      contentContainerStyle={styles.content}
      scrollEnabled={overflows}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      pointerEvents={overflows ? 'auto' : 'box-none'}
      // iOS의 ScrollView는 box-none이어도 빈 곳의 터치를 잡는다. 자기 누름 영역만 화면 밖으로 밀어낸다.
      hitSlop={Platform.OS === 'ios' && !overflows ? passThroughHitSlop(windowWidth) : undefined}
      onContentSizeChange={(_width, height) => {
        // 접어 숨기면 0으로 온다. 다시 펼쳤을 때 쓰도록 재 둔 값을 지킨다.
        if (height > 0) setContentHeight(height);
      }}
      onLayout={(event) => {
        const { height } = event.nativeEvent.layout;
        if (height > 0) setViewHeight(height);
      }}
      onScrollBeginDrag={() => {
        followRef.current.following = false;
      }}
    >
      {children}
      {/* iOS는 자식이 영역 밖으로 조금이라도 나가 있어야 위에서 민 뒤에도 자식의 누름을 찾는다. */}
      <View style={styles.bleed} pointerEvents="none" collapsable={false} accessible={false} />
    </ScrollView>
  );
}
