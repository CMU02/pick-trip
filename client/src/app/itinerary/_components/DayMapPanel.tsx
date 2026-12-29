import {
  ArrowExpand01Icon,
  ArrowShrink01Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useMemo } from "react";

import { FOCUS_CLASS } from "@/components/surfaceStyles";
import { dayTravelLabel } from "@/lib/itineraryTravel";
import { cn } from "@/lib/utils";
import type { Day, TravelMode } from "@/types/itinerary";
import type { ItineraryMapData } from "@/types/map";
import { ItineraryMap } from "./ItineraryMap";

interface DayMapPanelProps {
  // withTravel을 거친 날. 시간표와 같은 이동 합계를 적는다.
  days: Day[];
  mapData: ItineraryMapData;
  selectedDayIndex: number;
  className?: string;
  heightClassName: string;
  // 지도 오른쪽 위 펼치기 버튼의 상태와 토글.
  expandable: {
    expanded: boolean;
    onToggle: () => void;
    // 넓은 화면에서 이미 화면을 채우는 지도라면 버튼을 숨긴다.
    buttonClassName?: string;
  };
  // 선택된 일정안의 이동수단. 이동수단을 모르는 호출부(저장된 일정 재조회 등)는
  // 기존과 같은 CAR 기본값을 쓴다.
  travelMode?: TravelMode;
}

/**
 * 지도를 둘 자리가 필요한지. 좌표를 푸는 동안에도 자리를 잡아 두어 나중에 시간표가
 * 밀리지 않게 하고, 위치를 아는 장소가 하나도 없는 일정이면 지도를 두지 않는다.
 */
export function hasMapArea(mapData: ItineraryMapData): boolean {
  return (
    mapData.status === "loading" ||
    mapData.days.some((day) => day.points.length > 0)
  );
}

// 선택한 일차 하나만 보여주는 지도. 왼쪽 위에 일차·장소 수·이동 요약을
// 얹는다(pointer-events-none으로 지도 드래그를 막지 않는다).
export function DayMapPanel({
  days,
  mapData,
  selectedDayIndex,
  className,
  heightClassName,
  expandable,
  travelMode = "CAR",
}: DayMapPanelProps) {
  const day = days[selectedDayIndex];
  const mapDay = day
    ? mapData.days.find((d) => d.dayIndex === day.dayIndex)
    : undefined;
  // ItineraryMap에 넘기는 배열 리터럴을 mapDay가 실제로 바뀔 때만 새로
  // 만든다. 그냥 [mapDay]로 넘기면 expandable.expanded 토글처럼 mapDay와
  // 무관한 리렌더에도 매번 새 배열이 생겨, ItineraryMap의 데이터 이펙트가
  // 다시 돌면서 "고정 구도"가 그 순간(전환 중일 수도 있는) 박스 크기로
  // 덮어써져 버린다.
  const mapDays = useMemo(() => (mapDay ? [mapDay] : []), [mapDay]);

  if (!day) return null;

  const { expanded, onToggle, buttonClassName } = expandable;
  const travelLabel = dayTravelLabel(day, travelMode, mapDay);

  return (
    <section
      aria-label="일정 지도"
      className={cn("relative isolate overflow-hidden bg-muted", className)}
    >
      <ItineraryMap
        variant="day"
        days={mapDays}
        className="h-full"
        heightClassName={heightClassName}
        isResolving={mapData.status === "loading"}
        // 확대/축소 토글마다(expanded가 바뀔 때) 지도를 고정 구도로
        // 되돌린다 — 박스 모양이 바뀌어도 배율이 흔들리지 않고, 사용자가
        // 지도를 움직여놨어도 항상 같은 화면으로 복귀한다.
        resetViewKey={expanded}
        bare
      />

      <div className="pointer-events-none absolute top-3 left-3 z-10 flex max-w-[calc(100%-80px)] items-center gap-2 rounded-lg border border-border bg-background px-3 py-1.5 text-[13px] leading-5 shadow-sm">
        <span className="flex-none font-medium">{day.dayIndex}일차</span>
        <span className="truncate text-muted-foreground tabular-nums">
          {[`${day.items.length}곳`, travelLabel].filter(Boolean).join(" · ")}
        </span>
      </div>

      <button
        type="button"
        onClick={onToggle}
        aria-label={expanded ? "지도 축소" : "지도 확대"}
        aria-pressed={expanded}
        className={cn(
          "absolute top-3 right-3 z-10 flex size-9 items-center justify-center rounded-lg border border-border bg-background shadow-sm transition-colors hover:bg-accent max-md:size-11 pointer-coarse:size-11",
          FOCUS_CLASS,
          buttonClassName,
        )}
      >
        <HugeiconsIcon
          icon={expanded ? ArrowShrink01Icon : ArrowExpand01Icon}
          size={16}
          strokeWidth={2}
        />
      </button>
    </section>
  );
}
