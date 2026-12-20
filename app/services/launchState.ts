// 시작 애니메이션(LaunchOverlay)이 홈으로 넘어가도 되는지 알리는 작은 저장소.
// 내비게이션 상태를 App의 React state로 두면 화면이 바뀔 때마다 앱 전체가 다시 그려지므로,
// NavigationContainer의 onReady·onStateChange에서 여기에 적고 오버레이만 구독한다.
//
// waiting: 앱 안 스플래시(Auth)가 로그인·바구니 복원을 기다리는 중
// ready:   Auth를 벗어나 홈(Main)이 그려졌다 → 애니메이션이 끝나면 걷어 낸다
// skip:    딥 링크처럼 Auth를 거치지 않고 열렸다 → 애니메이션 없이 바로 걷어 낸다

export type LaunchPhase = 'waiting' | 'ready' | 'skip';

let phase: LaunchPhase = 'waiting';
const listeners = new Set<() => void>();

export function getLaunchPhase(): LaunchPhase {
  return phase;
}

export function subscribeLaunchPhase(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

// 지금 화면 이름을 알린다. isInitial은 NavigationContainer가 처음 준비됐을 때(onReady)다.
// 한 번 ready/skip이 되면 바뀌지 않는다(세션 만료로 Auth에 다시 가도 시작 애니메이션은 다시 없다).
export function noteLaunchRoute(routeName: string | undefined, isInitial: boolean): void {
  if (phase !== 'waiting' || routeName === undefined) return;
  if (routeName === 'Auth') return;
  phase = isInitial ? 'skip' : 'ready';
  for (const listener of listeners) listener();
}
