import { Alert02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";

import { SMALL_BUTTON_CLASS } from "@/components/surfaceStyles";
import { suggestionKey } from "@/lib/itineraryVariants";
import { cn } from "@/lib/utils";
import type { ItinerarySuggestion } from "@/types/itinerary";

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
  if (suggestions.length === 0) return null;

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
        {suggestions.map((suggestion) => (
          <li
            key={suggestionKey(suggestion)}
            className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 py-2 text-sm leading-5 text-muted-foreground last:pb-0"
          >
            <span className="min-w-0 flex-1 basis-48">
              {suggestion.message}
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
