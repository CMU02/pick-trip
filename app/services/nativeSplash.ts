import * as NativeSplash from 'expo-splash-screen';

// 네이티브 스플래시는 기본적으로 첫 React 화면이 그려지자마자 사라진다. 그 순간 앱 안
// 스플래시(screens/SplashScreen)는 큰 PNG를 아직 디코딩 중이라 배경 단색이 한두 프레임
// 먼저 보인다. 그래서 네이티브 스플래시를 붙잡아 두었다가 이미지가 그려진 뒤에 내린다.

// 이미지가 끝내 로드되지 않거나, 딥 링크로 앱 안 스플래시를 거치지 않고 열리는 경우에도
// 네이티브 스플래시가 남지 않도록 이 시간이 지나면 무조건 내린다.
export const NATIVE_SPLASH_FALLBACK_MS = 2000;

let hidden = false;
let fallbackTimer: ReturnType<typeof setTimeout> | null = null;

// 앱 진입점의 모듈 최상위에서 한 번 부른다. 컴포넌트 안에서 부르면 이미 내려간 뒤일 수 있다.
export function holdNativeSplash(): void {
  if (hidden) return;
  NativeSplash.preventAutoHideAsync().catch(() => {
    // 이미 내려갔거나 네이티브 스플래시가 없는 환경이면 붙잡을 것이 없다.
  });
  // Fast Refresh 등으로 다시 불려도 대비책 타이머는 하나만 둔다.
  if (fallbackTimer !== null) clearTimeout(fallbackTimer);
  fallbackTimer = setTimeout(hideNativeSplash, NATIVE_SPLASH_FALLBACK_MS);
}

// 여러 곳(이미지 로드 완료, 첫 화면이 스플래시가 아닐 때, 시간 초과)에서 불려도 한 번만 내린다.
export function hideNativeSplash(): void {
  if (fallbackTimer !== null) {
    clearTimeout(fallbackTimer);
    fallbackTimer = null;
  }
  if (hidden) return;
  hidden = true;
  NativeSplash.hideAsync().catch(() => {
    // 세션 만료로 앱 안 스플래시가 다시 그려질 때처럼 내릴 것이 없으면 무시한다.
  });
}
