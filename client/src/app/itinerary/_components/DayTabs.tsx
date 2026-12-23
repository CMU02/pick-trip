"use client";

import { FOCUS_CLASS } from "@/components/surfaceStyles";
import { formatDistanceKm } from "@/lib/itinerary";
import { cn } from "@/lib/utils";
import type { Day } from "@/types/itinerary";
import type { ItineraryMapDay } from "@/types/map";

interface DayTabsProps {
  days: Day[];
  // 일차별 지도 데이터. 탭 라벨의 거리(실도로 우선)를 뽑는 데만 쓴다.
  mapDaysByIndex: Map<number, ItineraryMapDay>;
  selectedIndex: number;
  onSelect: (index: number) => void;
}

// 탭 하나의 보조 라벨: "4곳 · 38.5km". 실도로 route 거리가 있으면 그걸,
// 없으면 백엔드 스케줄러 값, 둘 다 없으면 곳 수만.
function subLabel(day: Day, mapDay?: ItineraryMapDay): string {
  const km = mapDay?.route
    ? formatDistanceKm(mapDay.route.totalDistanceMeters / 1000)
    : formatDistanceKm(day.totalTravelKm);
  return [`${day.items.length}곳`, km].filter(Boolean).join(" · ");
}

// 일차 탭. 하루짜리 일정은 탭이 의미 없으므로 렌더하지 않는다. 날이 많으면 줄을
// 바꾸지 않고 옆으로 넘긴다.
export function DayTabs({
  days,
  mapDaysByIndex,
  selectedIndex,
  onSelect,
}: DayTabsProps) {
  if (days.length <= 1) return null;

  return (
    <div
      role="tablist"
      aria-label="일차 선택"
      className="flex w-fit max-w-full overflow-x-auto rounded-lg bg-muted p-[3px] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {days.map((day, index) => {
        const selected = index === selectedIndex;
        return (
          <button
            key={day.dayId}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => onSelect(index)}
            className={cn(
              "inline-flex h-8 flex-none items-center rounded-md px-3 text-sm font-medium whitespace-nowrap transition-colors max-md:h-11 pointer-coarse:h-11 focus-visible:-outline-offset-2",
              FOCUS_CLASS,
              selected
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {day.dayIndex}일차
            <span className="ml-1.5 text-xs font-normal text-muted-foreground tabular-nums">
              {subLabel(day, mapDaysByIndex.get(day.dayIndex))}
            </span>
          </button>
        );
      })}
    </div>
  );
}
