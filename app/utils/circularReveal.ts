import { APP_BAR_HEIGHT, ROUND_ICON_BUTTON_SIZE, SCREEN_SIDE_PADDING } from '../constants/layout';

// 홈 대시보드 ↔ 지도 홈 원형 전환의 수치. mautils.com 테마 토글(View Transition)과 같은 시간·곡선이다.
export const REVEAL_DURATION_MS = 600;
export const REVEAL_EASING = [0.65, 0, 0.35, 1] as const;

export interface Point {
  x: number;
  y: number;
}

// 앱 바 맨 오른쪽 원형 버튼의 중심. 홈의 "지도로 보기"와 지도 홈의 "대시보드로 보기"가 같은
// 상수로 같은 자리에 놓여서, 두 방향 모두 이 점에서 원이 퍼지고 줄어든다.
export function toggleButtonCenter(screenWidth: number, topInset: number): Point {
  return {
    x: screenWidth - SCREEN_SIDE_PADDING - ROUND_ICON_BUTTON_SIZE / 2,
    y: topInset + APP_BAR_HEIGHT / 2,
  };
}

// 원이 화면을 다 덮는 반지름 = 가장 먼 모서리까지의 거리. 올려서 모서리에 1px 틈이 남지 않게 한다.
export function revealMaxRadius(center: Point, width: number, height: number): number {
  return Math.ceil(
    Math.hypot(Math.max(center.x, width - center.x), Math.max(center.y, height - center.y)),
  );
}

// 열리는 도중 닫기로 뒤집으면, 이미 열린 만큼(progress 0..1)만 걸려 되돌아간다.
export function reverseDuration(progress: number): number {
  return REVEAL_DURATION_MS * Math.min(Math.max(progress, 0), 1);
}

// 닫기에 걸리는 시간. 다 열린 상태(open)에서 닫으면 늘 전체 시간이다 — 이때 JS 스레드에서 읽은
// progress는 UI 스레드 반영 전의 옛 값(0)일 수 있어서 쓰지 않는다. 여는 도중이면 열린 만큼만.
export function closeDuration(fromOpen: boolean, progress: number): number {
  return fromOpen ? REVEAL_DURATION_MS : reverseDuration(progress);
}

// 지도 홈 자신만 스택에서 빼는 동작. 화면의 navigation.goBack()은 target 없이 가서
// StackRouter가 source를 무시하고 맨 위 화면을 뺀다 — 닫는 사이 위에 화면(딥링크 등)이
// 올라오면 엉뚱한 화면이 닫히고 지도 홈은 닫는 중인 채(터치 차단)로 남는다.
// target을 스택 key로 주면 source(이 화면 route.key)만 정확히 뺀다. 화면 navigation.dispatch가
// source를 채운다.
export function popSelfAction(stackKey: string) {
  return { type: 'POP', payload: { count: 1 }, target: stackKey } as const;
}
