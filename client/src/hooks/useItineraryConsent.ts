import { useAuth } from "@/hooks/useAuth";
import { readMemberHint } from "@/lib/memberHint";
import { requestAiConsent } from "@/stores/aiConsentStore";

/**
 * AI로 일정을 만드는 동작을 감싼다. 동의하지 않았으면 먼저 묻는다. 로그인하지 않은 사람에게
 * 보이는 예시는 AI를 쓰지 않으므로 묻지 않는다.
 */
export function useItineraryConsent() {
  const { status } = useAuth();
  return (onAgree: () => void, onDecline?: () => void) => {
    const usesAi =
      status === "authenticated" ||
      (status === "loading" && readMemberHint() !== null);
    if (usesAi) requestAiConsent("itinerary", onAgree, onDecline);
    else onAgree();
  };
}
