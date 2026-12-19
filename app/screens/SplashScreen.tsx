import { Image, StyleSheet, View } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../constants/colors';

const Container = styled(View)`
  flex: 1;
  background-color: ${COLORS.coral500};
`;

const LoadingBar = styled(View)`
  position: absolute;
  bottom: 64px;
  align-self: center;
  width: 44px;
  height: 3px;
  border-radius: 2px;
  background-color: rgba(255, 255, 255, 0.85);
`;

// require한 이미지는 원본 픽셀 크기(1170×2532)를 기본 width/height로 받는다.
// absoluteFill만 주면 Android에서 그 크기가 이겨 화면이 확대되므로 크기를 화면에 맞춘다.
const styles = StyleSheet.create({
  image: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },
});

// 앱을 처음 켤 때 로그인/바구니 복원이 끝날 때까지(RootNavigator.AuthGate) 보여주는
// 브랜드 스플래시 화면. 최소 노출 시간은 AuthGate가 별도로 보장한다.
// iOS 네이티브 스플래시와 같은 이미지(app.json expo-splash-screen ios.image)를 같은 cover로 깔아,
// 네이티브 스플래시가 사라질 때 화면이 바뀌지 않고 그대로 이어지게 한다.
export function SplashScreen() {
  return (
    <Container>
      <Image
        source={require('../assets/splash.png')}
        resizeMode="cover"
        style={styles.image}
        accessibilityRole="image"
        accessibilityLabel="PickTrip"
      />
      <LoadingBar />
    </Container>
  );
}
