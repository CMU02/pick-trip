import type { RevealPhase } from '../components/organisms/CircularReveal';

// 홈 탭 안의 지도 모드. 닫힘 → 여는 중 → 열림 → 닫는 중 → 닫힘. 원형 전환(CircularReveal)이
// 끝났다는 신호(revealEnd)로 다음 단계로 넘어간다.
export type MapMode = 'closed' | RevealPhase;

export type MapModeEvent =
  | { type: 'open' }
  | { type: 'close' }
  | { type: 'revealEnd'; phase: 'opening' | 'closing' };

export function mapModeReducer(mode: MapMode, event: MapModeEvent): MapMode {
  switch (event.type) {
    case 'open':
      return mode === 'closed' ? 'opening' : mode;
    case 'close':
      // 닫는 중 연타·홈 탭 재탭은 한 번만 처리한다.
      return mode === 'opening' || mode === 'open' ? 'closing' : mode;
    case 'revealEnd':
      // 닫기로 뒤집은 뒤 늦게 온 "다 열림" 신호는 버린다.
      if (event.phase === 'opening') return mode === 'opening' ? 'open' : mode;
      return mode === 'closing' ? 'closed' : mode;
  }
}

export interface MapHomeBottomInput {
  glass: boolean;
  insetBottom: number;
  tabBarTotal: number;
}

// 지도 홈 아래 요약 카드·입력창을 띄울 높이. 하단 탭 위에 놓는다.
// 유리(시스템 탭 바)는 탭 화면의 하단 안전 영역에 탭 바 높이가 들어 있고(MainTabNavigator 참고),
// 캡슐 탭 바는 시스템 버튼 위에서 끝나는 탭 화면 위에 떠 있어 탭 바 높이만 비우면 된다.
export function mapHomeBottomInset({
  glass,
  insetBottom,
  tabBarTotal,
}: MapHomeBottomInput): number {
  return glass ? insetBottom : tabBarTotal;
}

// 지도 위 대화 패널 높이. 화면의 3분의 1쯤만 써서 위로 지도와 지도 버튼이 보이게 한다.
export function mapChatHeight(windowHeight: number): number {
  return Math.min(320, Math.max(200, Math.round(windowHeight * 0.34)));
}
