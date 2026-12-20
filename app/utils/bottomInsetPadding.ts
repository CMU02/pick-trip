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
  if (tone === 'white') return Math.max(insetBottom, 8);
  if (os === 'android') return Math.max(insetBottom + 12, 28);
  return 28;
}

export function sheetBottomPadding(insetBottom: number, os: string): number {
  if (os === 'android') return Math.max(insetBottom + 20, 40);
  return 40;
}
