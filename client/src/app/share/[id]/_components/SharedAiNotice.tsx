"use client";

import { useState } from "react";

import { AiItineraryNotice } from "@/app/itinerary/_components/AiItineraryNotice";
import type { Day } from "@/types/itinerary";

/** 공유받은 일정의 AI 안내. 화면이 서버 컴포넌트라 신고했는지를 여기서 기억한다. */
export function SharedAiNotice({ days }: { days: Day[] }) {
  const [isReported, setIsReported] = useState(false);
  return (
    <div className="mt-5 empty:hidden">
      <AiItineraryNotice
        days={days}
        isReported={isReported}
        onReported={() => setIsReported(true)}
      />
    </div>
  );
}
