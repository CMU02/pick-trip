import type { IoniconName } from '../types/icon';

export type TabKey = 'home' | 'explore' | 'basket' | 'profile';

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
  basket: 'basket-outline',
  profile: 'person-outline',
};

const FILLED_ICON: Record<TabKey, IoniconName> = {
  home: 'home',
  explore: 'search',
  basket: 'basket',
  profile: 'person',
};

// Android(Material 3)는 고른 탭을 속이 찬 아이콘으로 바꾼다.
// iOS 캡슐은 시안대로 늘 선 아이콘이고 색과 알약 배경으로만 구분한다.
export function tabBarIcon(key: TabKey, active: boolean, os: string): IoniconName {
  return os === 'android' && active ? FILLED_ICON[key] : OUTLINE_ICON[key];
}
