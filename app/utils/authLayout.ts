// 로그인 화면을 줄이지 않고 다 보이는 데 필요한 높이(상태바·홈 막대 제외). 글자 줄은 글꼴 배율만큼 커진다.
const FIXED_HEIGHT = 508;
const TEXT_HEIGHT = 168;
const GUEST_FIXED_HEIGHT = 24;
const GUEST_TEXT_HEIGHT = 17;

interface AuthScreenSize {
  os: string;
  usableHeight: number;
  fontScale: number;
  hasGuestButton: boolean;
}

// 위쪽 코랄 영역의 여백을 줄여야 하는지. 버튼이 세 개인 iOS에서만 줄인다.
export function isCompactAuthScreen({
  os,
  usableHeight,
  fontScale,
  hasGuestButton,
}: AuthScreenSize): boolean {
  if (os !== 'ios') return false;
  const fixed = FIXED_HEIGHT + (hasGuestButton ? GUEST_FIXED_HEIGHT : 0);
  const text = TEXT_HEIGHT + (hasGuestButton ? GUEST_TEXT_HEIGHT : 0);
  return usableHeight < fixed + text * fontScale;
}
