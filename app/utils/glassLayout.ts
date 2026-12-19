// Liquid Glass 화면에서 본문이 떠 있는 앱 바·탭 바·입력창 밑으로 들어갈 때 쓰는 여백 계산.
// 유리를 쓰면 탭 화면이 안전 영역 밖까지 그려지므로, 안전 영역 값을 여기서 직접 더한다.
// RN에 기대지 않는 순수 함수라 상수는 호출하는 쪽에서 넘긴다.

export function glassTopContentInset(insetTop: number, appBarHeight: number, base: number): number {
  return insetTop + appBarHeight + base;
}

export function glassTabBarBottom(insetBottom: number, tabBarBottom: number): number {
  return insetBottom + tabBarBottom;
}

export function glassBottomClearance(base: number, insetBottom: number): number {
  return base + insetBottom;
}

export interface FloatingDockInput {
  keyboardHeight: number;
  followKeyboard: boolean;
  insetBottom: number;
  tabBarTotal: number;
}

// 키보드를 따라가는 입력창은 키보드 바로 위에, 아니면 탭 바 위에 놓인다.
export function floatingDockBottom({
  keyboardHeight,
  followKeyboard,
  insetBottom,
  tabBarTotal,
}: FloatingDockInput): number {
  if (followKeyboard && keyboardHeight > 0) return keyboardHeight;
  return insetBottom + tabBarTotal;
}

export function floatingDockScrollBottom(
  dockHeight: number,
  dockBottom: number,
  extra: number,
): number {
  return dockHeight + dockBottom + extra;
}
