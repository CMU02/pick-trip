import type { IoniconName } from '../types/icon';

export type TabKey = 'home' | 'explore' | 'talk' | 'basket' | 'profile';

// 캡슐 탭 바와 Material 바가 같은 순서·이름을 쓴다.
export const TABS: { key: TabKey; label: string }[] = [
  { key: 'home', label: '홈' },
  { key: 'explore', label: '탐색' },
  { key: 'talk', label: '대화' },
  { key: 'basket', label: '바구니' },
  { key: 'profile', label: '내 정보' },
];

// 캡슐은 높이(63)가 정해져 있고 폭은 내용만큼이라, 글자는 이 배율까지만 키운다.
export const CAPSULE_MAX_FONT_SCALE = 1.2;

// 다섯 탭을 넓은 여백으로 놓으면 최대 배율에서 약 338이라, 360보다 좁으면 좁혀야 화면 안에 든다.
// 좁혀도 탭 폭은 44(아이콘 20 + 12×2) 아래로 내려가지 않는다.
export function capsuleSpacing(windowWidth: number) {
  return windowWidth < 360
    ? { padding: 12, activePadding: 14, gap: 4 }
    : { padding: 16, activePadding: 18, gap: 8 };
}

export interface TabBarMetrics {
  // 탭 바 자체 높이
  height: number;
  // 화면(하단 안전 영역 윗변)에서 띄우는 거리
  bottom: number;
}

// Android는 Material 3 하단 내비게이션 바다: 폭 전체를 쓰고 바닥에 붙으며 높이는 80이다.
// iOS(26 미만)는 떠 있는 캡슐(탭 49 + 안쪽 여백 6×2 + 테두리)을 안전 영역 위에 바로 앉힌다.
export function tabBarMetrics(os: string): TabBarMetrics {
  if (os === 'android') return { height: 80, bottom: 0 };
  return { height: 63, bottom: 0 };
}

const OUTLINE_ICON: Record<TabKey, IoniconName> = {
  home: 'home-outline',
  explore: 'search-outline',
  talk: 'chatbubble-outline',
  basket: 'basket-outline',
  profile: 'person-outline',
};

const FILLED_ICON: Record<TabKey, IoniconName> = {
  home: 'home',
  explore: 'search',
  talk: 'chatbubble',
  basket: 'basket',
  profile: 'person',
};

// Android(Material 3)는 고른 탭을 속이 찬 아이콘으로 바꾼다.
// iOS 캡슐은 시안대로 늘 선 아이콘이고 색과 알약 배경으로만 구분한다.
export function tabBarIcon(key: TabKey, active: boolean, os: string): IoniconName {
  return os === 'android' && active ? FILLED_ICON[key] : OUTLINE_ICON[key];
}
