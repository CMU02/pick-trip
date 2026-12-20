// 키보드 이벤트의 시간·곡선을 LayoutAnimation 설정으로 바꾼다.
// 유리 화면의 홈 입력창은 KeyboardAvoidingView 대신 bottom 값을 직접 바꾸는데,
// 이 설정을 함께 걸어야 KeyboardAvoidingView처럼 키보드와 같은 속도로 움직인다.
// RN에 기대지 않는 순수 함수라서 곡선 이름은 LayoutAnimation.Types의 값을 그대로 적는다.
const LAYOUT_ANIMATION_TYPES = [
  'spring',
  'linear',
  'easeInEaseOut',
  'easeIn',
  'easeOut',
  'keyboard',
] as const;

type LayoutAnimationType = (typeof LAYOUT_ANIMATION_TYPES)[number];

export interface KeyboardLayoutAnimation {
  duration: number;
  update: { type: LayoutAnimationType };
}

export function keyboardLayoutAnimation(
  duration: number,
  easing: string,
): KeyboardLayoutAnimation | null {
  if (!duration) return null;
  const type = LAYOUT_ANIMATION_TYPES.find((name) => name === easing) ?? 'keyboard';
  return { duration, update: { type } };
}
