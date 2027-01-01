// Liquid Glass 화면에서 본문이 떠 있는 앱 바·탭 바·입력창 밑으로 들어갈 때 쓰는 여백 계산.
// 유리를 쓰면 탭 화면이 안전 영역 밖까지 그려지므로, 안전 영역 값을 여기서 직접 더한다.
// 유리 탭 화면의 insetBottom은 홈 인디케이터와 시스템 탭 바를 합한 값이다(MainTabNavigator 참고).
// RN에 기대지 않는 순수 함수라 상수는 호출하는 쪽에서 넘긴다.

export function glassTopContentInset(insetTop: number, appBarHeight: number, base: number): number {
  return insetTop + appBarHeight + base;
}

export function glassBottomClearance(base: number, insetBottom: number): number {
  return base + insetBottom;
}

export interface FloatingDockInput {
  keyboardHeight: number;
  followKeyboard: boolean;
  insetBottom: number;
}

// 키보드를 따라가는 입력창은 키보드 바로 위에, 아니면 탭 바 위에 놓인다.
export function floatingDockBottom({
  keyboardHeight,
  followKeyboard,
  insetBottom,
}: FloatingDockInput): number {
  // 단축키 막대만 뜨는 하드웨어 키보드는 탭 바보다 낮아서, 탭 바 위보다 내려가지 않게 한다.
  if (followKeyboard && keyboardHeight > 0) return Math.max(keyboardHeight, insetBottom);
  return insetBottom;
}

export function floatingDockScrollBottom(
  dockHeight: number,
  dockBottom: number,
  extra: number,
): number {
  return dockHeight + dockBottom + extra;
}

// 높이를 onLayout으로 재는 하단 바 위로 스크롤 본문이 끝나게 하는 여백.
// 첫 렌더에서는 아직 재지 못했으므로(0) 어림값을 쓰고, 잰 뒤에는 실제 높이를 쓴다(큰 글씨로 커진 바 포함).
export function measuredScrollBottom(measured: number, estimate: number, extra: number): number {
  return (measured > 0 ? measured : estimate) + extra;
}

// 높이가 글씨 크기·안내 문구에 따라 커지는 하단 Dock 위로 스크롤 본문이 끝나게 하는 여백.
// 잰 Dock 높이 + 여유가 지금 여백(current)보다 크면(큰 글씨, 안내 문구가 보일 때) 그 값을 쓰고,
// 아니거나 아직 재지 못했으면(0 이하) 지금 여백 그대로다.
export function scrollBottomAboveDock(
  current: number,
  measuredDock: number,
  extra: number,
): number {
  if (measuredDock <= 0) return current;
  return Math.max(current, measuredDock + extra);
}

// 본문이 떠 있는 앱 바 밑으로 들어갔는지. 위로 튕길 때와 당겨서 새로 고칠 때는 위치가 음수라 아니다.
// 맨 위로 돌아와도 1포인트 이하의 오차가 남을 수 있어 그만큼은 맨 위로 본다.
export function isScrolledUnderBar(offsetY: number): boolean {
  return offsetY > 1;
}

// 하단 Dock 그라데이션이 아래에서 solidFromBottom 높이까지 진하게 남는 단계(투명, 진해지는 곳, 바닥).
// 안내 문구나 큰 글씨로 Dock이 커져도 진한 자리가 버튼에서 벗어나지 않게 아래에서부터 잰다.
export function dockFadeLocations(
  dockHeight: number,
  solidFromBottom: number,
): readonly [number, number, number] {
  if (dockHeight <= solidFromBottom) return [0, 0, 1];
  return [0, 1 - solidFromBottom / dockHeight, 1];
}
