import {
  APP_BAR_HEIGHT,
  HOME_WORDMARK_HEIGHT,
  HOME_WORDMARK_WIDTH,
  SCREEN_SIDE_PADDING,
} from '../constants/layout';

// 시작 애니메이션(components/organisms/LaunchOverlay) 배치. 좌표는 스플래시 시안(390x844, 앱 아이콘·
// 스플래시 시안 아티팩트의 "스플래시 C")을 기준으로 하고, 화면 크기에 맞게 줄이거나 가운데로 모은다.

export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

const DESIGN_WIDTH = 390;
// 이 높이보다 낮은 화면(예: 375x667)은 전체를 줄여 구름이 위로 잘리지 않게 한다.
const MIN_DESIGN_HEIGHT = 740;
// 워드마크 그림(assets/brand/wordmark.png)의 세로/가로 비.
const WORDMARK_ASPECT = 102 / 350;

// 구름 상자(390x300) 안의 원. cloud는 구름 몸통, dots는 담이 쪽 작은 생각 방울(큰 것 → 작은 것).
export const LAUNCH_CIRCLES = {
  cloud: [
    { x: 110, y: 120, r: 62 },
    { x: 175, y: 85, r: 74 },
    { x: 252, y: 100, r: 70 },
    { x: 290, y: 145, r: 52 },
    { x: 222, y: 160, r: 64 },
    { x: 140, y: 165, r: 58 },
  ],
  dots: [
    { x: 262, y: 244, r: 14 },
    { x: 286, y: 280, r: 8 },
  ],
} as const;

export interface LaunchLayout {
  scale: number;
  cloud: Rect;
  shadow: Rect;
  word: Rect;
  dami: Rect;
}

export function launchLayout(width: number, height: number): LaunchLayout {
  const s = Math.min(width / DESIGN_WIDTH, height / MIN_DESIGN_HEIGHT);
  const ox = (width - DESIGN_WIDTH * s) / 2;
  // 담이는 화면 아래에 붙이고(얼굴 아래쪽은 화면 밖), 구름은 담이 위에 같은 간격으로 둔다.
  const cloudTop = height - 594 * s;
  return {
    scale: s,
    cloud: { left: ox, top: cloudTop, width: 390 * s, height: 300 * s },
    // 구름 그림자 그림(assets/launch/cloud-shadow.png)은 구름 상자보다 사방 20 크다.
    shadow: { left: ox - 20 * s, top: cloudTop - 20 * s, width: 430 * s, height: 350 * s },
    word: {
      left: ox + 111 * s,
      top: cloudTop + 94 * s,
      width: 168 * s,
      height: 168 * s * WORDMARK_ASPECT,
    },
    // 담이 얼굴 그림(assets/launch/dami.png)은 520 상자에서 빈 곳을 잘라 낸 것이다.
    dami: { left: ox + 14 * s, top: height - 284 * s, width: 362 * s, height: 319.67 * s },
  };
}

// 홈(HomeContent) 머리 막대의 워드마크 자리. 시작 애니메이션 끝에 스플래시 워드마크가 이 자리로 들어간다.
export function homeWordmarkRect(barTopInset: number): Rect {
  return {
    left: SCREEN_SIDE_PADDING,
    top: barTopInset + (APP_BAR_HEIGHT - HOME_WORDMARK_HEIGHT) / 2,
    width: HOME_WORDMARK_WIDTH,
    height: HOME_WORDMARK_HEIGHT,
  };
}

// RN 변환은 가운데를 기준으로 확대한다. from을 to에 겹치는 이동량과 배율.
// 크기를 재기 전(폭 0)에는 배율을 1로 둬 NaN·Infinity가 변환에 들어가지 않게 한다.
export function wordmarkDock(
  from: Rect,
  to: Rect,
): { translateX: number; translateY: number; scale: number } {
  return {
    translateX: to.left + to.width / 2 - (from.left + from.width / 2),
    translateY: to.top + to.height / 2 - (from.top + from.height / 2),
    scale: from.width > 0 ? to.width / from.width : 1,
  };
}

// 걷히는 바탕의 아래 가장자리 높이(x 위치에서). 바탕은 화면 높이 + 반원(반지름 = 화면 폭의 절반)
// 크기이고, progress(0~1)만큼 위로 올라간다. 가장자리는 가운데가 가장 낮고 양 끝이 높다.
export function curtainEdgeY(x: number, progress: number, width: number, height: number): number {
  const r = width / 2;
  const bottom = (height + r) * (1 - progress);
  const dx = Math.min(Math.abs(x - r), r);
  return bottom - (r - Math.sqrt(r * r - dx * dx));
}

// 걷히는 바탕의 양 끝 가장자리가 상태 바 영역(위 인셋)을 벗어나는 진행도(0~1). 이때부터 상태 바 아래가
// 홈이므로 상태 바 아이콘을 어둡게 바꾼다.
export function curtainUncoversTop(width: number, height: number, insetTop: number): number {
  const r = width / 2;
  if (height + r <= 0) return 1;
  return Math.min(1, Math.max(0, 1 - (insetTop + r) / (height + r)));
}
