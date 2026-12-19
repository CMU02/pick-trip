import { Image, StyleSheet, useWindowDimensions, View } from 'react-native';
import styled from 'styled-components';
import { hideNativeSplash } from '../services/nativeSplash';

// iOS 네이티브 스플래시 배경(app.json expo-splash-screen ios.backgroundColor)과 같은 색.
// 이미지가 그려지기 전 한순간에도 다른 색이 비치지 않게 한다.
const Container = styled(View)`
  flex: 1;
  background-color: #ec6a4c;
`;

// require한 이미지는 원본 픽셀 크기를 기본 width/height로 받는다.
// absoluteFill만 주면 Android에서 그 크기가 이겨 화면이 확대되므로 크기를 화면에 맞춘다.
const styles = StyleSheet.create({
  image: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },
});

// 폰 세로 화면(약 9:19.5)보다 눈에 띄게 넓으면 태블릿용 정사각 이미지를 쓴다.
// 정사각 이미지는 가운데 75% 안에 그림을 모아 두어 iPad 세로·가로 어느 쪽으로 잘라도 담이가 보인다.
const TABLET_ASPECT = 0.6;

// 앱을 처음 켤 때 로그인/바구니 복원이 끝날 때까지(RootNavigator.AuthGate) 보여주는
// 브랜드 스플래시 화면. 최소 노출 시간은 AuthGate가 별도로 보장한다.
// 네이티브 스플래시와 같은 이미지(app.json expo-splash-screen ios.image / tabletImage)를
// 같은 cover로 깔고, 이미지가 그려진 뒤에 네이티브 스플래시를 내려 화면이 끊기지 않게 한다.
export function SplashScreen() {
  const { width, height } = useWindowDimensions();
  const isTablet = width / height > TABLET_ASPECT;

  return (
    <Container
      accessible
      accessibilityRole="image"
      accessibilityLabel="PickTrip, 불러오는 중"
      accessibilityState={{ busy: true }}
    >
      <Image
        source={isTablet ? require('../assets/splash-tablet.png') : require('../assets/splash.png')}
        resizeMode="cover"
        // Android 기본 페이드인(300ms) 동안 배경색이 비치지 않도록 끈다.
        fadeDuration={0}
        onLoadEnd={hideNativeSplash}
        style={styles.image}
      />
    </Container>
  );
}
