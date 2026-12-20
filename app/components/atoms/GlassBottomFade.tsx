import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet } from 'react-native';
import { GLASS_FADE_COLORS, GLASS_FADE_LOCATIONS } from '../../constants/glass';

// 떠 있는 탭 바·입력창 뒤에 까는 흰 그라데이션. 본문이 유리 뒤로 지나가도 아래쪽이 어지럽지 않게 한다.
export function GlassBottomFade({ height }: { height: number }) {
  return (
    <LinearGradient
      colors={GLASS_FADE_COLORS}
      locations={GLASS_FADE_LOCATIONS}
      style={[styles.fade, { height }]}
      pointerEvents="none"
    />
  );
}

const styles = StyleSheet.create({
  fade: { position: 'absolute', bottom: 0, left: 0, right: 0 },
});
