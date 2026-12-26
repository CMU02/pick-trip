// 헤더 검색이 펼쳐지고 접히는 동안의 상태. settled가 false면 아직 움직이는 중이다.
export interface HeaderSearchMotion {
  open: boolean;
  settled: boolean;
}

export const SEARCH_EXPAND_MS = 320;
// 접을 때 오른쪽 버튼이 다시 보이기까지의 시간(useHideWhileSearching의 지연 180 + 나타남 200).
export const SIDE_BUTTONS_RETURN_MS = 380;

// 검색어를 들고 처음부터 펼친 채 들어온 화면은 움직임이 없으므로 바로 누를 수 있다.
export function initialSearchMotion(open: boolean): HeaderSearchMotion {
  return { open, settled: true };
}

// 움직이는 도중에 방향이 바뀌어도 처음부터 다시 기다린다.
export function changeSearchMotion(motion: HeaderSearchMotion, open: boolean): HeaderSearchMotion {
  return motion.open === open ? motion : { open, settled: false };
}

// 움직임이 끝날 때까지 남은 시간. 이미 끝났으면 null.
export function searchSettleDelay({ open, settled }: HeaderSearchMotion): number | null {
  if (settled) return null;
  return open ? SEARCH_EXPAND_MS : SIDE_BUTTONS_RETURN_MS;
}

export interface HeaderSearchControls {
  closeTouchable: boolean;
  sideButtonsTouchable: boolean;
  sideButtonsRemoved: boolean;
}

// 펼치고 접는 동안에는 나타나는 버튼을 막는다. 연타한 손이 같은 자리에 새로 온 버튼에 닿기 때문이다.
export function headerSearchControls({ open, settled }: HeaderSearchMotion): HeaderSearchControls {
  return {
    closeTouchable: open && settled,
    sideButtonsTouchable: !open && settled,
    // 투명도와 pointerEvents는 외부 키보드 포커스를 막지 못해, 다 사라진 뒤에는 화면에서 뺀다.
    sideButtonsRemoved: open && settled,
  };
}
