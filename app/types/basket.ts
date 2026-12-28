import type { CompanionType, StylePreference } from './companion';
import type { Priority } from './priority';

export interface BasketItem {
  itemId: string;
  contentId: string;
  title: string | null;
  thumbnailUrl: string | null;
  priority: Priority;
  // 사용자가 직접 지정한 희망 체류시간(분, 10~480). null이면 콘텐츠 타입별 기본값을 따른다.
  // 서버 PATCH는 null을 "미변경"으로 다루므로, 지정했던 값이 null로 돌아가면 동기화할 때 지우고
  // 다시 담는다(services/basketService.ts).
  desiredStayMinutes: number | null;
}

export interface BasketConditions {
  region: string | null;
  travelDate: string | null;
  duration: number | null;
  companion: CompanionType | null;
  stylePrefs: StylePreference[];
}

export interface Basket {
  basketId: string | null;
  conditions: BasketConditions;
  items: BasketItem[];
}
