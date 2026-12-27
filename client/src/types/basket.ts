import type { Content } from "@/types/content";
import type { Region } from "@/types/region";
import type { ServerCompanionCondition } from "@/types/travel-condition";

export type BasketPriority = "MUST" | "SHOULD" | "OPTIONAL";

export const PRIORITY_LABELS: Record<BasketPriority, string> = {
  MUST: "꼭 가기",
  SHOULD: "가면 좋음",
  OPTIONAL: "시간 남으면",
};

// 정하지 않은 우선순위를 보이고 보낼 때의 값.
export const DEFAULT_PRIORITY: BasketPriority = "SHOULD";

export interface BasketItem {
  content: Content;
  addedAt: number;
  priority: BasketPriority | null;
  // 사용자가 직접 지정한 희망 체류시간(분). null이면 AI가 알아서 정한다.
  desiredStayMinutes: number | null;
  // 여행을 시작할 곳. 한 곳에만 있다.
  isStart?: true;
}

export const priorityOf = (item: BasketItem): BasketPriority =>
  item.priority ?? DEFAULT_PRIORITY;

// 바구니를 바꿀 수 없는 동안 누르면 알리는 까닭.
export const BASKET_WAITING =
  "답을 기다리는 중이에요. 답이 오면 바구니를 바꿀 수 있어요.";
export const BASKET_BUSY =
  "다른 변경을 적용하는 중이에요. 잠시 뒤에 다시 눌러 주세요.";

// ── 서버 바구니 API 계약 (/api/v1/baskets/*) ──────────────────────
// 백엔드 우선순위 enum은 프론트 BasketPriority와 이름이 다르다.
export type ServerBasketPriority = "MUST_VISIT" | "PREFERRED" | "OPTIONAL";

export const BASKET_PRIORITY_TO_SERVER: Record<
  BasketPriority,
  ServerBasketPriority
> = {
  MUST: "MUST_VISIT",
  SHOULD: "PREFERRED",
  OPTIONAL: "OPTIONAL",
};

export interface UpdateBasketConditionsRequest {
  region: Region;
  travelDate: string; // "YYYY-MM-DD"
  duration: number;
  companions: ServerCompanionCondition[];
}

export interface AddBasketItemRequest {
  contentId: string;
  priority: ServerBasketPriority;
  title?: string;
  thumbnailUrl?: string;
  contentTypeId?: string;
  desiredStayMinutes?: number;
}

export interface BasketItemResponse {
  itemId: string;
  contentId: string;
  title: string;
  thumbnailUrl?: string;
  contentTypeId?: string;
  priority: ServerBasketPriority;
  desiredStayMinutes?: number | null;
}

export interface Conditions {
  region: Region;
  travelDate: string;
  duration: number;
  companions: ServerCompanionCondition[];
}

export interface BasketResponse {
  basketId: string;
  conditions: Conditions;
  items: BasketItemResponse[];
}
