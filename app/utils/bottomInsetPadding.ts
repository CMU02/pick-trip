// 화면 바닥에 절대 배치되는 바·시트의 아래 여백.
// 절대 배치(bottom: 0)는 부모 SafeAreaView의 padding-bottom을 무시하므로, 시스템 버튼(Android 3버튼 바 약 48)
// 높이를 직접 더해야 버튼이 시스템 버튼 뒤로 들어가지 않는다.
// iOS 값은 기존 시안 값을 그대로 둔다.

export type ItineraryBarTone = 'gray' | 'white';

export function itineraryBarBottomPadding(
  tone: ItineraryBarTone,
  insetBottom: number,
  os: string,
): number {
  if (tone === 'white') {
    // Android 3버튼 바는 scrim 없이 투명해서, 안전 영역만 비우면 버튼 아래 끝이 바 경계에 붙는다.
    return os === 'android' ? insetBottom + 8 : Math.max(insetBottom, 8);
  }
  if (os === 'android') return Math.max(insetBottom + 12, 28);
  return 28;
}

export function sheetBottomPadding(insetBottom: number, os: string): number {
  if (os === 'android') return Math.max(insetBottom + 20, 40);
  return 40;
}

// 유리 일정 하단 바(흰 tone)의 위 페이드 띠와 버튼 최소 높이. ItineraryBottomBar와 화면이 같이 쓴다.
export const ITINERARY_GLASS_FADE = 18;
export const ITINERARY_BUTTON_MIN_HEIGHT = 52;

// 유리 일정 하단 바를 onLayout으로 재기 전에 쓰는 어림 높이(기본 글씨 기준).
export function itineraryGlassBarEstimate(insetBottom: number, os: string): number {
  return (
    ITINERARY_GLASS_FADE +
    ITINERARY_BUTTON_MIN_HEIGHT +
    itineraryBarBottomPadding('white', insetBottom, os)
  );
}

// 콘텐츠 상세 하단 고정 Dock(바구니에 담기·길찾기)의 아래 여백. 일정 결과 흰 바와 같은 이유로
// Android에서는 투명 3버튼 바 위로 8을 더 띄운다. 안전 영역이 없으면 최소 14다.
export function detailDockBottom(insetBottom: number, os: string): number {
  return os === 'android' ? Math.max(insetBottom + 8, 14) : Math.max(insetBottom, 14);
}
