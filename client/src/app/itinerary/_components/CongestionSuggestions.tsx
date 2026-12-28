import { Alert02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";

import { SMALL_BUTTON_CLASS } from "@/components/surfaceStyles";
import { fillJosa } from "@/lib/dami/surfaceRules";
import { suggestionKey } from "@/lib/itineraryVariants";
import { cn } from "@/lib/utils";
import type { ItinerarySuggestion } from "@/types/itinerary";

// 서버 바구니에 이름이 없으면 이름 자리가 비거나 "null"인 채로 온다("12시쯤 은(는) 너무 …").
const NAME_MISSING = /(^|\s)(null)?(은\(는\)|을\(를\))/;

interface CongestionSuggestionsProps {
  suggestions: ItinerarySuggestion[];
  onAccept: (suggestion: ItinerarySuggestion) => void;
  onReject: (suggestion: ItinerarySuggestion) => void;
}

// 혼잡 기반 순서변경 제안(suggestions[])의 안내 배너. 서버는 제안대로
// 재정렬하지 않으므로, "수락" 클릭 시 클라이언트가 직접 순서를 바꾼다
// (applySuggestion). 답한 제안은 스토어가 뺀다.
export function CongestionSuggestions({
  suggestions,
  onAccept,
  onReject,
}: CongestionSuggestionsProps) {
  // 이름이 없으면 무엇을 바꾸자는 말인지 알 수 없다.
  const shown = suggestions.filter(
    ({ message }) => !NAME_MISSING.test(message),
  );
  if (shown.length === 0) return null;

  return (
    <div className="rounded-lg border border-border px-4 py-4">
      <p className="flex items-center gap-2 text-sm leading-5 font-medium">
        <HugeiconsIcon
          icon={Alert02Icon}
          size={16}
          strokeWidth={2}
          className="flex-none"
        />
        붐비는 시간을 피하는 순서
      </p>
      <ul className="mt-1 divide-y divide-border">
        {shown.map((suggestion) => (
          <li
            key={suggestionKey(suggestion)}
            className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 py-2 text-sm leading-5 text-muted-foreground last:pb-0"
          >
            <span className="min-w-0 flex-1 basis-48">
              {fillJosa(suggestion.message)}
            </span>
            <span className="flex gap-2">
              {suggestion.swapWithContentId && (
                <button
                  type="button"
                  onClick={() => onAccept(suggestion)}
                  className={cn(SMALL_BUTTON_CLASS, "text-foreground")}
                >
                  순서 바꾸기
                </button>
              )}
              <button
                type="button"
                onClick={() => onReject(suggestion)}
                className={SMALL_BUTTON_CLASS}
              >
                괜찮아요
              </button>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
