import { createLoginPreviewScheduler } from "@/app/itinerary/_lib/loginPreviewSchedule";
import { shownStay } from "@/lib/basketEdit";
import { swapItems } from "@/lib/itineraryEdit";
import type { BasketItem } from "@/types/basket";
import type {
  Day,
  Item,
  ItineraryGenerateResponse,
  ItinerarySuggestion,
  ItineraryVariant,
} from "@/types/itinerary";
import type { Region } from "@/types/region";

// variants가 아예 비어 있을 때(테스트 픽스처 등, generateItinerary는 항상
// 최소 1개를 보장한다) 결과 화면이 크래시하지 않도록 돌려줄 빈 안.
const EMPTY_VARIANT_METRICS = {
  totalTravelMinutes: null,
  totalWalkingMinutes: null,
  totalTransitCost: null,
  placeCount: null,
  unavailableReasons: {},
} as const;

// 사용자가 탭으로 고른 이동수단별 안. 인덱스가 범위를 벗어나면(예: 이전
// 생성에서 골랐던 인덱스가 새 생성의 variants 수보다 큼) 0번째로 되돌린다.
export function activeVariantOf(
  data: ItineraryGenerateResponse,
  selectedIndex: number,
): ItineraryVariant {
  if (data.variants.length === 0) {
    return {
      label: "",
      travelMode: "CAR",
      title: data.title,
      days: data.days,
      adjustments: data.adjustments,
      metrics: EMPTY_VARIANT_METRICS,
    };
  }
  const clamped = Math.min(
    Math.max(selectedIndex, 0),
    data.variants.length - 1,
  );
  return data.variants[clamped];
}

export function suggestionKey(suggestion: ItinerarySuggestion): string {
  return `${suggestion.dayIndex}:${suggestion.contentId}:${suggestion.swapWithContentId ?? ""}`;
}

/** 붐비는 곳과 먼저 갈 곳의 자리를 맞바꾼다. 서버는 순서를 바꿔 주지 않는다. */
export function applySuggestion(
  days: Day[],
  { dayIndex, contentId, swapWithContentId }: ItinerarySuggestion,
): Day[] {
  return swapWithContentId
    ? swapItems(days, dayIndex, contentId, swapWithContentId)
    : days;
}

/** 아직 답하지 않았고, 그날에 두 곳이 모두 남아 있는 제안. */
export function openSuggestions(
  days: Day[],
  suggestions: ItinerarySuggestion[],
  closedKeys: string[],
): ItinerarySuggestion[] {
  return suggestions.filter((suggestion) => {
    const { dayIndex, contentId, swapWithContentId } = suggestion;
    const items = days.find((day) => day.dayIndex === dayIndex)?.items ?? [];
    const isInDay = (id: string | null) =>
      items.some((item) => item.contentId === id);
    return (
      !closedKeys.includes(suggestionKey(suggestion)) &&
      isInDay(contentId) &&
      isInDay(swapWithContentId)
    );
  });
}

/** 로그인하지 않은 사람에게 보일 예시. 담은 순서대로 앞날부터 고르게 나눠 놓는다. */
export function buildLoginPreviewItinerary(
  items: BasketItem[],
  region: Region,
  startDate: string,
  nights: number,
  dayStartTimes?: (string | null)[],
): ItineraryGenerateResponse {
  const dayCount = nights + 1;
  // 백엔드는 dayIndex를 1부터 채번하므로(DayCard.tsx 참고) 미리보기도 동일하게 맞춘다.
  const days = Array.from({ length: dayCount }, (_, i) => ({
    dayId: `preview-day-${i}`,
    dayIndex: i + 1,
    items: [] as Item[],
  }));

  // 사용자가 시작 시각을 지정했을 때만 그 시각이 반영된 것처럼 가짜 시간대를
  // 붙인다. 지정 안 했으면 null을 주므로 시각 칸은 "·" 자리표시로 남는다.
  const nextTimeRange = createLoginPreviewScheduler(dayStartTimes);

  items.forEach((item, index) => {
    // 3곳 2일이면 1·2번 / 3번이다. 날보다 적게 담았으면 앞날부터 한 곳씩 놓는다.
    const dayIndex = Math.floor(
      (index * dayCount) / Math.max(items.length, dayCount),
    );
    const day = days[dayIndex];
    const timeRange = nextTimeRange(
      dayIndex,
      shownStay(item, item.content.defaultStayMinutes),
    );
    day.items.push({
      itemId: `preview-item-${index}`,
      contentId: item.content.id,
      title: item.content.name,
      order: day.items.length,
      // 예시라는 안내는 시간표 위에 한 번만 둔다.
      reason: "",
      pinned: item.priority === "MUST",
      startTime: timeRange?.startTime,
      endTime: timeRange?.endTime,
    });
  });

  const adjustments: string[] = [];
  return {
    title: "미리보기 일정",
    region,
    travelDate: startDate,
    duration: nights,
    days,
    // 로컬에서 만든 가짜 데이터라 스케줄러 조정 내역이 없다.
    adjustments,
    // 로컬 목데이터라 이동수단별 안을 만들 수 없다 — 자동차 단일안 하나로
    // 맞춰 variants를 쓰는 화면도 그대로 동작하게 한다.
    variants: [
      {
        label: "자동차 힐링 루트",
        travelMode: "CAR",
        title: "미리보기 일정",
        days,
        adjustments,
        metrics: {
          totalTravelMinutes: null,
          totalWalkingMinutes: null,
          totalTransitCost: null,
          placeCount: null,
          unavailableReasons: {},
        },
      },
    ],
    suggestions: [],
  };
}
