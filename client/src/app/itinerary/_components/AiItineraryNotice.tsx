import { AiReportButton } from "@/components/AiReportButton";
import { itineraryAiText } from "@/lib/aiReportText";
import type { Day } from "@/types/itinerary";

interface AiItineraryNoticeProps {
  days: Day[];
  adjustments?: string[];
  isReported: boolean;
  onReported: () => void;
}

/** AI가 짠 일정임을 알리고 그 설명을 신고하게 한다. AI가 쓴 글이 남아 있지 않으면 두지 않는다. */
export function AiItineraryNotice({
  days,
  adjustments,
  isReported,
  onReported,
}: AiItineraryNoticeProps) {
  const content = itineraryAiText(days, adjustments);
  if (!content) return null;
  return (
    <div className="flex items-center gap-1">
      <p className="text-sm leading-5 text-muted-foreground">
        AI가 짠 일정이에요. 설명이 사실과 다를 수 있어요.
      </p>
      <AiReportButton
        target="ITINERARY"
        content={content}
        question={null}
        isReported={isReported}
        onReported={onReported}
        className="-my-3"
      />
    </div>
  );
}
