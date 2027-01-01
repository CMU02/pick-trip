import { type ReactNode, useState } from 'react';
import { type LayoutChangeEvent, StyleSheet, View } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { APP_BAR_HEIGHT } from '../../constants/layout';
import { LIQUID_GLASS } from '../../services/liquidGlass';
import { GlassTopFade } from '../atoms/GlassTopFade';

// 그라데이션이 앱 바 아래로 더 내려오는 길이. 본문이 유리 버튼 밑에서 자연스럽게 사라지게 한다.
const FADE_EXTRA = 24;

interface FloatingAppBarProps {
  children: ReactNode;
  // 본문이 앱 바 밑으로 들어갔는지(useTopFade). 그때만 뒤에 흰 흐림을 깐다.
  scrolled: SharedValue<boolean>;
  // 앱 바 줄의 실제 높이(상단 안전 영역 제외). 화면은 이 값으로 본문 위쪽 여백을 잡는다.
  onBarHeight?: (height: number) => void;
}

// 유리일 때 앱 바를 본문 위에 띄워, 스크롤하면 본문이 유리 버튼 밑으로 지나가게 한다.
// 토스트(zIndex 50)보다 아래에 두고, 빈 영역은 터치를 본문으로 흘려보낸다.
// 유리가 아니면 지금처럼 흐름 안에 그대로 둔다.
export function FloatingAppBar({ children, scrolled, onBarHeight }: FloatingAppBarProps) {
  const insets = useSafeAreaInsets();
  const [barHeight, setBarHeight] = useState(APP_BAR_HEIGHT);

  if (!LIQUID_GLASS) return <>{children}</>;

  const handleLayout = (event: LayoutChangeEvent) => {
    const height = event.nativeEvent.layout.height;
    setBarHeight(height);
    onBarHeight?.(height);
  };

  return (
    <View style={styles.bar} pointerEvents="box-none">
      <GlassTopFade height={insets.top + barHeight + FADE_EXTRA} visible={scrolled} />
      <View style={{ paddingTop: insets.top }} pointerEvents="box-none">
        <View onLayout={handleLayout} pointerEvents="box-none">
          {children}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 10 },
});
