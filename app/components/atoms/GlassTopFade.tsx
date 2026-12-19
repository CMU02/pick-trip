import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet } from 'react-native';

const COLORS_TOP = [
  'rgba(255,255,255,0.96)',
  'rgba(255,255,255,0.9)',
  'rgba(255,255,255,0)',
] as const;
const LOCATIONS_TOP = [0, 0.72, 1] as const;

// 떠 있는 앱 바 뒤에 까는 흰 그라데이션. 본문이 앱 바 밑으로 지나갈 때 제목과 버튼이 묻히지 않게 한다.
export function GlassTopFade({ height }: { height: number }) {
  return (
    <LinearGradient
      colors={COLORS_TOP}
      locations={LOCATIONS_TOP}
      style={[styles.fade, { height }]}
      pointerEvents="none"
    />
  );
}

const styles = StyleSheet.create({
  fade: { position: 'absolute', top: 0, left: 0, right: 0 },
});
