// 시작 애니메이션(LaunchOverlay)이 어느 단계인지 알리는 작은 저장소.
// 내비게이션 상태를 App의 React state로 두면 화면이 바뀔 때마다 앱 전체가 다시 그려지므로,
// NavigationContainer의 onReady·onStateChange에서 여기에 적고 필요한 곳만 구독한다.
//
// pending: 내비게이션이 아직 첫 화면을 정하지 않았다(딥 링크 확인 중) → 네이티브 스플래시를 붙잡아 둔다
// waiting: 앱 안 스플래시(Auth)가 로그인·바구니 복원을 기다리는 중 → 애니메이션이 마지막 장면에 머문다
// ready:   Auth를 벗어나 홈(Main)이 그려졌다 → 애니메이션이 끝나면 걷어 낸다
// exiting: 걷어 내는 중이다 → 아래 화면이 드러나므로 보조 기술에서 숨기지 않는다
// skip:    딥 링크처럼 Auth를 거치지 않고 열렸다 → 애니메이션 없이 지나간다
// done:    애니메이션이 끝났다

export type LaunchPhase = 'pending' | 'waiting' | 'ready' | 'exiting' | 'skip' | 'done';

let phase: LaunchPhase = 'pending';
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

function setPhase(next: LaunchPhase): void {
  if (next === phase) return;
  phase = next;
  for (const listener of listeners) listener();
}

// 시작 애니메이션이 화면(과 그 아래 내비게이션)을 다 덮고 있을 수 있는 단계인지.
export function isLaunchCovering(p: LaunchPhase): boolean {
  return p === 'pending' || p === 'waiting' || p === 'ready';
}

// 지금 화면 이름을 알린다. isInitial은 NavigationContainer가 처음 준비됐을 때(onReady)다.
// 애니메이션이 덮고 있는 동안에는 세션 만료로 Auth에 돌아가면 다시 기다린다(그 아래가 홈이 아니므로).
// 첫 화면을 모르면(undefined) Auth가 아니니 건너뛴다. 아래 화면을 보조 기술에서 계속 숨기지 않게.
export function noteLaunchRoute(routeName: string | undefined, isInitial: boolean): void {
  if (phase === 'pending') {
    if (isInitial) setPhase(routeName === 'Auth' ? 'waiting' : 'skip');
    return;
  }
  if (routeName === undefined) return;
  if (phase === 'waiting' || phase === 'ready') {
    setPhase(routeName === 'Auth' ? 'waiting' : 'ready');
  }
}

// 오버레이가 걷어 내기 시작할 때 부른다. 그 뒤에는 Auth로 돌아가도 되돌리지 않는다.
export function startLaunchExit(): void {
  if (phase === 'ready') setPhase('exiting');
}

// 시작 애니메이션이 다 걷혔을 때 오버레이가 부른다.
export function finishLaunch(): void {
  if (phase === 'waiting' || phase === 'ready' || phase === 'exiting') setPhase('done');
}
