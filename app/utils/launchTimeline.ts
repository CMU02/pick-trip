// 시작 애니메이션 시간표(ms). 시안 A "생각이 떠오르는 담이"를 옮긴 값이다.
// 들어오는 동작은 앱을 켠 뒤(그림을 다 불러온 뒤)부터, 나가는 동작은 걷어 내기 시작한 뒤부터 잰다.

export interface LaunchStep {
  start: number;
  duration: number;
}

// 이 시점까지 들어오는 동작이 끝나고 담이가 한 번 들썩인다. 앱 준비(로그인·바구니 복원)가 끝났으면
// 여기서 바로 걷어 내고, 아직이면 마지막 장면에 머문다.
export const LAUNCH_INTRO_MS = 2150;
// 걷어 내는 데 걸리는 시간. 끝나면 오버레이를 없앤다.
export const LAUNCH_EXIT_MS = 800;

export const LAUNCH_INTRO = {
  // Android 시스템 스플래시는 단색이라 그 색에서 그라데이션으로 스며들게 한다.
  gradient: { start: 0, duration: 350 },
  dami: { start: 0, duration: 600 },
  // [큰 방울, 작은 방울] — 담이에 가까운 작은 방울이 먼저 뜬다.
  dots: [
    { start: 630, duration: 320 },
    { start: 500, duration: 320 },
  ],
  puffs: [0, 1, 2, 3, 4, 5].map((i) => ({ start: 760 + i * 55, duration: 460 })),
  shadow: { start: 760, duration: 540 },
  word: { start: 1050, duration: 450 },
  bob: { start: 1450, duration: 700 },
} as const;

// 워드마크는 걷히는 바탕이 홈 로고를 드러내기 전에 그 자리에 닿아야 한다. 먼저 드러나면 로고가
// 두 개로 겹쳐 보인다(utils/launchTimeline.test.ts가 화면 크기별로 확인한다).
export const LAUNCH_EXIT = {
  word: { start: 0, duration: 480 },
  cloud: { start: 0, duration: 520 },
  dami: { start: 0, duration: 480 },
  curtain: { start: 200, duration: 600 },
} as const;

// cubic-bezier 곡선 값(x1, y1, x2, y2). 오버레이는 Easing.bezierFn에 그대로 넘긴다.
export const LAUNCH_EASE = {
  // 담이·방울·구름이 살짝 넘치게 튀어 오른다
  overshoot: [0.34, 1.56, 0.64, 1],
  smooth: [0.4, 0, 0.2, 1],
  exit: [0.7, 0, 0.2, 1],
  sink: [0.5, 0, 0.8, 0.4],
} as const;

// t(ms)에서 그 동작이 얼마나 진행됐는지(0~1). UI 스레드에서도 부른다.
export function stepProgress(t: number, step: LaunchStep): number {
  'worklet';
  if (t <= step.start) return 0;
  if (t >= step.start + step.duration) return 1;
  return (t - step.start) / step.duration;
}
