// 일정 장소 더보기 메뉴의 위쪽 위치. 누른 지점 아래에 띄우고, 아래가 모자라면 누른 지점 위로 올린다.
// 위아래 경계는 안전 영역(상태 바, 홈 인디케이터·Android 3버튼 바)을 기준으로 잡고,
// 안전 영역이 작은 기기에서도 예전처럼 최소 40은 비운다.

const EDGE_MIN = 40;
const TOP_MARGIN = 8;
const BOTTOM_MARGIN = 12;

export interface TimelineMenuInput {
  anchorY: number;
  menuHeight: number;
  gap: number;
  windowHeight: number;
  insetTop: number;
  insetBottom: number;
}

export function timelineMenuTop({
  anchorY,
  menuHeight,
  gap,
  windowHeight,
  insetTop,
  insetBottom,
}: TimelineMenuInput): number {
  const minTop = Math.max(insetTop + TOP_MARGIN, EDGE_MIN);
  const maxBottom = windowHeight - Math.max(insetBottom + BOTTOM_MARGIN, EDGE_MIN);
  // 아래로 띄워도 상태 바 아래에서 시작하고, 위로 올려도 아래 끝이 바 경계를 넘지 않게 한다.
  const below = Math.max(minTop, anchorY + gap);
  if (below + menuHeight <= maxBottom) return below;
  return Math.max(minTop, Math.min(anchorY - gap - menuHeight, maxBottom - menuHeight));
}
