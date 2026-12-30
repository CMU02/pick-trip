"use client";

import { useMemo, useState } from "react";

import { useItineraryMapData } from "@/hooks/useItineraryMapData";
import { markStayOnly, withTravel } from "@/lib/itineraryTravel";
import { cn } from "@/lib/utils";
import type { Day, TravelMode } from "@/types/itinerary";
import type { ItineraryMapData } from "@/types/map";
import { timeNoteOf } from "../_lib/legLabels";
import { type ItemPlaces, useItemPlaces } from "../_lib/useItemPlaces";
import { AdjustmentsNotice } from "./AdjustmentsNotice";
import { DayCard } from "./DayCard";
import { DayMapPanel, hasMapArea } from "./DayMapPanel";
import { DayRouteInfo } from "./DayRouteInfo";
import { DayTabs } from "./DayTabs";

interface ItineraryResultProps {
  // adjustments는 generate(미리보기) 응답에만 있다.
  data: {
    days: Day[];
    adjustments?: string[];
    // 이동 수단이 남지 않은 옛 일정은 없거나 null이다. 자동차로 본다.
    travelMode?: TravelMode | null;
  };
  // 장소 사진과 분류를 이미 풀어 둔 경우(공유 SSR) 넘긴다. 없으면 조회한다.
  places?: ItemPlaces;
  // 저장 스냅샷·공유 SSR 처럼 좌표/경로를 이미 해석해둔 경우 그대로 넘긴다.
  // 없으면 내부에서 days 로 라이브 해석한다.
  mapData?: ItineraryMapData;
}

/** 공유받은 일정. 자기 지도를 시간표 옆(좁으면 위)에 그리고, 고치지 않는다. */
export function ItineraryResult({
  data,
  places,
  mapData,
}: ItineraryResultProps) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [isMapExpanded, setIsMapExpanded] = useState(false);

  const { adjustments = [] } = data;
  const knownMode = data.travelMode ?? undefined;
  const travelMode = knownMode ?? "CAR";
  const days = useMemo(() => markStayOnly(data.days), [data.days]);

  // mapData 가 오면 라이브 해석은 건너뛴다(빈 배열 → 쿼리 0개).
  const liveMapData = useItineraryMapData(mapData ? [] : days);
  const resolvedMapData = mapData ?? liveMapData;
  const mapDaysByIndex = new Map(
    resolvedMapData.days.map((d) => [d.dayIndex, d]),
  );

  // 실도로 길찾기(route)가 잡힌 날이 하나라도 있으면 이동값 산출 기준을 안내한다.
  const hasAnyRoute = resolvedMapData.days.some((d) => d.route);

  const dayIndex = Math.max(0, Math.min(selectedIndex, days.length - 1));
  const selectedDay = days[dayIndex];
  const timedDays = days.map((day) =>
    withTravel(day, mapDaysByIndex.get(day.dayIndex), travelMode),
  );

  const resolvedPlaces = useItemPlaces(selectedDay, places);
  const mapDay = selectedDay && mapDaysByIndex.get(selectedDay.dayIndex);

  const showMap = hasMapArea(resolvedMapData);
  const isTwoColumn = showMap && !isMapExpanded;

  return (
    <div
      className={cn(
        "flex flex-1 flex-col gap-6",
        isTwoColumn && "lg:grid lg:grid-cols-2 lg:gap-8",
      )}
    >
      <section className="@container flex min-w-0 flex-1 flex-col">
        <DayTabs
          days={days}
          mapDaysByIndex={mapDaysByIndex}
          selectedIndex={dayIndex}
          onSelect={setSelectedIndex}
        />

        {adjustments.length > 0 && (
          <div className="mt-4">
            <AdjustmentsNotice adjustments={adjustments} />
          </div>
        )}

        {selectedDay ? (
          <div className={cn(days.length > 1 && "pt-6")}>
            <DayCard
              day={timedDays[dayIndex]}
              mapDay={mapDay}
              places={resolvedPlaces}
              travelMode={knownMode}
              timeNote={timeNoteOf(selectedDay, mapDay, travelMode)}
            />
            <DayRouteInfo
              mapDay={mapDay}
              travelMode={travelMode}
              hasAnyRoute={hasAnyRoute}
            />
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            아직 만든 일정이 없어요
          </p>
        )}
      </section>

      {showMap && (
        // 시간표 다음에 읽히게 뒤에 두고, 좁은 화면이나 펼쳤을 때는 보이는 자리만
        // 위로 올린다. 두 번 그리면 SDK와 상태가 중복된다.
        <div className={isTwoColumn ? "max-lg:order-first" : "order-first"}>
          <DayMapPanel
            days={timedDays}
            mapData={resolvedMapData}
            travelMode={knownMode}
            selectedDayIndex={dayIndex}
            className={cn(
              "rounded-xl border border-border",
              isTwoColumn && "lg:sticky lg:top-[calc(var(--header-h)+24px)]",
            )}
            heightClassName={
              isMapExpanded
                ? "h-[60dvh]"
                : "h-60 lg:h-[calc(100dvh-var(--header-h)-48px)] lg:max-h-[720px]"
            }
            expandable={{
              expanded: isMapExpanded,
              onToggle: () => setIsMapExpanded((prev) => !prev),
            }}
          />
        </div>
      )}
    </div>
  );
}
