import { Image, Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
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

// 정사각 태블릿 이미지는 가운데 75% 안에 그림을 모아 두어 세로·가로 어느 쪽으로 잘라도 담이가 보인다.
// iOS 네이티브 스플래시는 화면 비율이 아니라 기기 종류(iPad)로 tabletImage를 고르므로, iOS에서는
// 같은 기준을 써야 Split View처럼 좁은 창에서도 두 스플래시가 같은 이미지를 보여 준다.
// Android 네이티브 스플래시는 가운데 마크만 쓰므로 화면 비율로 고른다(폰 세로 약 9:19.5보다 넓으면 태블릿).
const TABLET_ASPECT = 0.6;

function useTabletSplash(): boolean {
  const { width, height } = useWindowDimensions();
  if (Platform.OS === 'ios') return Platform.isPad;
  return height > 0 && width / height > TABLET_ASPECT;
}

// 로그인/바구니 복원이 끝날 때까지(RootNavigator.AuthGate) 보여주는 브랜드 스플래시 화면.
// 앱을 켤 때는 시작 애니메이션(components/organisms/LaunchOverlay)이 위를 덮고 있어, 이 화면은
// 세션 만료로 Auth에 다시 왔을 때 보인다. 최소 노출 시간은 AuthGate가 별도로 보장한다.
// 그림은 시작 애니메이션의 마지막 장면과 같은 구성(구름 속 PickTrip + 담이)이다.
export function SplashScreen() {
  const isTablet = useTabletSplash();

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
