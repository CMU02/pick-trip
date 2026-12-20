import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet } from 'react-native';

const COLORS_BOTTOM = [
  'rgba(255,255,255,0)',
  'rgba(255,255,255,0.3)',
  'rgba(255,255,255,0.8)',
  'rgba(255,255,255,0.92)',
] as const;
const LOCATIONS_BOTTOM = [0, 0.4, 0.75, 1] as const;

// 떠 있는 탭 바·입력창 뒤에 까는 흰 그라데이션. 본문이 유리 뒤로 지나가도 아래쪽이 어지럽지 않게 한다.
export function GlassBottomFade({ height }: { height: number }) {
  return (
    <LinearGradient
      colors={COLORS_BOTTOM}
      locations={LOCATIONS_BOTTOM}
      style={[styles.fade, { height }]}
      pointerEvents="none"
    />
  );
}

const styles = StyleSheet.create({
  fade: { position: 'absolute', bottom: 0, left: 0, right: 0 },
});
