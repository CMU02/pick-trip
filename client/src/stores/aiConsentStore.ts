import { create } from "zustand";

import { grantAiConsent, hasAiConsent } from "@/lib/aiConsent";

export type AiUse = "talk" | "itinerary";

export interface AiConsentRequest {
  use: AiUse;
  onAgree: () => void;
  onDecline?: () => void;
  // 묻는 창을 연 것. 닫으면 여기로 돌아간다.
  opener: Element | null;
}

/** 지금 묻고 있는 동의. 창은 화면 틀의 AiConsentHost가 그린다. */
export const useAiConsentStore = create<{ request: AiConsentRequest | null }>(
  () => ({ request: null }),
);

/**
 * AI로 내용을 보내는 동작을 이것으로 감싼다. 동의했으면 바로 하고, 아니면 먼저 묻는다.
 * 이미 묻는 중이면 창을 더 띄우지 않고 그 동작은 하지 않는다.
 */
export function requestAiConsent(
  use: AiUse,
  onAgree: () => void,
  onDecline?: () => void,
): void {
  if (hasAiConsent()) {
    onAgree();
    return;
  }
  if (useAiConsentStore.getState().request) return;
  useAiConsentStore.setState({
    request: { use, onAgree, onDecline, opener: document.activeElement },
  });
}

/** 창을 닫은 뒤에 부른다. 하려던 동작을 잇거나 그만둔다. */
export function settleAiConsent(
  { onAgree, onDecline }: AiConsentRequest,
  isAgreed: boolean,
): void {
  if (!isAgreed) {
    onDecline?.();
    return;
  }
  grantAiConsent();
  onAgree();
}
