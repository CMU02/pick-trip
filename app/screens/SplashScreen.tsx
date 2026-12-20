import { Image, Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import styled from 'styled-components';

// 그림과 같은 바탕색. 이미지가 그려지기 전 한순간에도 다른 색이 비치지 않게 한다.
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
// iOS는 기기 종류(iPad)로, Android는 화면 비율로 고른다(폰 세로 약 9:19.5보다 넓으면 태블릿).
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
        style={styles.image}
      />
    </Container>
  );
}
