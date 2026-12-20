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
  // 처음 열린 방향. 'above'면 메뉴 높이가 바뀌어도(빼기 확인 단계) 누른 곳 위에 남는다.
  placement?: TimelineMenuPlacement;
}

export type TimelineMenuPlacement = 'below' | 'above';

export function timelineMenuTop({
  anchorY,
  menuHeight,
  gap,
  windowHeight,
  insetTop,
  insetBottom,
  placement,
}: TimelineMenuInput): number {
  const minTop = Math.max(insetTop + TOP_MARGIN, EDGE_MIN);
  const maxBottom = windowHeight - Math.max(insetBottom + BOTTOM_MARGIN, EDGE_MIN);
  // 아래로 띄워도 상태 바 아래에서 시작하고, 위로 올려도 아래 끝이 바 경계를 넘지 않게 한다.
  const above = Math.max(minTop, Math.min(anchorY - gap - menuHeight, maxBottom - menuHeight));
  if (placement === 'above') return above;
  const below = Math.max(minTop, anchorY + gap);
  if (below + menuHeight <= maxBottom) return below;
  return above;
}

// 계산된 위치가 누른 곳 아래면 below, 위면 above.
export function timelineMenuPlacement(top: number, anchorY: number): TimelineMenuPlacement {
  return top >= anchorY ? 'below' : 'above';
}

// 잰 메뉴 높이를 반영한다. 위치를 바꾸면 픽셀 반올림 때문에 잰 높이가 1씩 오갈 수 있어
// (위치→높이→위치 되먹임으로 카드가 떨린다) 1 이하 차이는 무시한다.
export function nextMenuHeight(prev: number, measured: number): number {
  return prev > 0 && Math.abs(prev - measured) <= 1 ? prev : measured;
}
