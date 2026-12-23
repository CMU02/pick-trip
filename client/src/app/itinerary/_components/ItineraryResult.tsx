"use client";

import type { ReactNode } from "react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { useItineraryMapData } from "@/hooks/useItineraryMapData";
import type { ParsedApiError } from "@/lib/errors";
import { hasEmptyDay } from "@/lib/itinerary";
import { cn } from "@/lib/utils";
import type { Content } from "@/types/content";
import type { Day, TravelMode } from "@/types/itinerary";
import type { ItineraryMapData } from "@/types/map";
import type { Region } from "@/types/region";
import { type ItemPlaces, useItemPlaces } from "../_lib/useItemPlaces";
import { ActionBar } from "./ActionBar";
import { AdjustmentsNotice } from "./AdjustmentsNotice";
import { AlternativePlacePicker } from "./AlternativePlacePicker";
import { DayCard } from "./DayCard";
import { DayMapPanel, hasMapArea } from "./DayMapPanel";
import { DayRouteInfo } from "./DayRouteInfo";
import { DayTabs } from "./DayTabs";

interface ItineraryEditor {
  region: Region;
  travelDate: string;
  duration: number;
  days: Day[];
  isDirty: boolean;
  isSaving: boolean;
  saveError: ParsedApiError | null;
  onMoveItem: (dayId: string, itemId: string, direction: "up" | "down") => void;
  onRemoveItem: (dayId: string, itemId: string) => void;
  onTogglePinned: (dayId: string, itemId: string) => void;
  onReplaceItem: (dayId: string, itemId: string, replacement: Content) => void;
  onSave: () => void;
}

interface ItineraryResultProps {
  // adjustments는 generate(미리보기) 응답에만 있다.
  data: { days: Day[]; adjustments?: string[] };
  editor?: ItineraryEditor;
  // 시간표 아래, 저장 버튼 위에 놓을 여행 요약.
  summary?: ReactNode;
  // 장소 사진과 분류를 이미 풀어 둔 경우(공유 SSR) 넘긴다. 없으면 조회한다.
  places?: ItemPlaces;
  // 저장 스냅샷·공유 SSR 처럼 좌표/경로를 이미 해석해둔 경우 그대로 넘긴다.
  // 없으면 내부에서 days 로 라이브 해석한다.
  mapData?: ItineraryMapData;
  // 레이아웃(ItineraryResultLayout) 안에서 쓸 때: 일차 선택 상태를 레이아웃이
  // 소유하고, 지도도 레이아웃이 그린다. 단독으로 쓸 때는(저장한 일정, 공유)
  // 둘 다 생략 → 내부 useState + 시간표 옆(좁으면 위) 지도.
  selectedDayIndex?: number;
  onSelectDay?: (index: number) => void;
  hideMap?: boolean;
  // 레이아웃(ItineraryResultLayout)이 조정 안내를 시간표 위에 직접 렌더할 때 true — 여기서는 중복 렌더를 막는다. 단독 렌더(공유·저장 목록)는
  // false(기본)로 두고 이 컴포넌트가 그린다.
  hideAdjustments?: boolean;
  // 일차 제목의 단계. 바로 위 제목이 h2인 곳(저장한 일정 목록)에서는 h3.
  dayHeading?: "h2" | "h3";
  // AI 추천(addedByAi) 배지를 저장 전 바로 지우는 전용 액션. editor와 무관하게
  // 저장 전 미리보기 화면(editor 없음)에서도 쓸 수 있게 별도로 둔다.
  onDismissAiSuggestion?: (dayId: string, itemId: string) => void;
  // 일정 생성 요청에 startContentId로 지정한 장소의 contentId. 신규 생성
  // 직후 미리보기 화면에서만 넘어온다 — 저장된 일정 재조회 경로는 원래
  // 요청값을 모르므로 생략한다.
  startContentId?: string;
  // 선택된 일정안의 이동수단. 저장된 일정 재조회·공유 페이지처럼 이동수단을
  // 모르는 경로는 기존과 같은 CAR 기본값을 쓴다(백엔드가 저장 응답에
  // travelMode를 담지 않는다).
  travelMode?: TravelMode;
}

export function ItineraryResult({
  data,
  editor,
  summary,
  places,
  mapData,
  selectedDayIndex,
  onSelectDay,
  hideMap = false,
  hideAdjustments = false,
  dayHeading,
  onDismissAiSuggestion,
  startContentId,
  travelMode = "CAR",
}: ItineraryResultProps) {
  const [replaceTarget, setReplaceTarget] = useState<{
    dayId: string;
    itemId: string;
  } | null>(null);
  const [internalDayIndex, setInternalDayIndex] = useState(0);
  const [isMapExpanded, setIsMapExpanded] = useState(false);

  const days = editor ? editor.days : data.days;
  const adjustments = data.adjustments ?? [];
  const blockedByEmptyDay = editor ? hasEmptyDay(days) : false;

  // mapData 가 오면 라이브 해석은 건너뛴다(빈 배열 → 쿼리 0개).
  const liveMapData = useItineraryMapData(mapData ? [] : days);
  const resolvedMapData = mapData ?? liveMapData;
  const mapDaysByIndex = new Map(
    resolvedMapData.days.map((d) => [d.dayIndex, d]),
  );

  // 실도로 길찾기(route)가 잡힌 날이 하나라도 있으면 이동값 산출 기준을 안내한다.
  const hasAnyRoute = resolvedMapData.days.some((d) => d.route);

  const rawIndex = selectedDayIndex ?? internalDayIndex;
  const selectIndex = onSelectDay ?? setInternalDayIndex;
  const dayIndex =
    days.length === 0 ? 0 : Math.min(Math.max(rawIndex, 0), days.length - 1);
  const selectedDay = days[dayIndex];
  // "출발" 배지는 여행 전체에서 시작 장소로 고정한 그 한 자리에만 붙어야
  // 한다. 첫째 날이 아니면 startContentId를 아예 넘기지 않는다 — 같은
  // 콘텐츠를 나중에 다시 방문해도 그 항목까지 배지가 붙는 걸 막는다.
  const isFirstDay = days.length > 0 && selectedDay === days[0];

  const resolvedPlaces = useItemPlaces(selectedDay, places);
  const mapDay = selectedDay && mapDaysByIndex.get(selectedDay.dayIndex);

  const showMap = !hideMap && hasMapArea(resolvedMapData);
  const isTwoColumn = showMap && !isMapExpanded;

  return (
    <div
      className={cn(
        "flex flex-1 flex-col gap-6",
        isTwoColumn && "lg:grid lg:grid-cols-2 lg:gap-8",
      )}
    >
      <section className="flex min-w-0 flex-1 flex-col">
        <DayTabs
          days={days}
          mapDaysByIndex={mapDaysByIndex}
          selectedIndex={dayIndex}
          onSelect={selectIndex}
        />

        {!hideAdjustments && adjustments.length > 0 && (
          <div className="mt-4">
            <AdjustmentsNotice adjustments={adjustments} />
          </div>
        )}

        {selectedDay ? (
          <div className={cn(hideMap && "pb-8", days.length > 1 && "pt-6")}>
            <DayCard
              day={selectedDay}
              mapDay={mapDay}
              places={resolvedPlaces}
              heading={dayHeading}
              onMoveItem={editor?.onMoveItem}
              onRemoveItem={editor?.onRemoveItem}
              onTogglePinned={editor?.onTogglePinned}
              onOpenReplacePicker={
                editor
                  ? (dayId, itemId) => setReplaceTarget({ dayId, itemId })
                  : undefined
              }
              onDismissAiSuggestion={onDismissAiSuggestion}
              startContentId={isFirstDay ? startContentId : undefined}
              travelMode={travelMode}
            />
            <DayRouteInfo
              day={selectedDay}
              mapDay={mapDay}
              travelMode={travelMode}
              hasAnyRoute={hasAnyRoute}
              canReorder={editor !== undefined}
            />
            {summary}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            아직 만든 일정이 없어요
          </p>
        )}

        {editor && (
          <ActionBar
            notice={
              <>
                {editor.saveError && (
                  <p role="alert" className="text-sm text-destructive">
                    {editor.saveError.message}
                    {editor.saveError.traceId &&
                      ` (참고: ${editor.saveError.traceId})`}
                  </p>
                )}
                {blockedByEmptyDay && (
                  <p className="text-sm text-muted-foreground">
                    장소가 없는 날이 있어 저장할 수 없어요. 일정을 다시 만들어
                    주세요.
                  </p>
                )}
              </>
            }
          >
            <Button
              className="flex-1"
              variant={editor.isDirty ? "default" : "outline"}
              disabled={!editor.isDirty || editor.isSaving || blockedByEmptyDay}
              onClick={editor.onSave}
            >
              {editor.isSaving ? "저장 중..." : "변경사항 저장"}
            </Button>
          </ActionBar>
        )}
      </section>

      {showMap && (
        // 시간표 다음에 읽히게 뒤에 두고, 좁은 화면이나 펼쳤을 때는 보이는 자리만
        // 위로 올린다. 두 번 그리면 SDK와 상태가 중복된다.
        <div className={isTwoColumn ? "max-lg:order-first" : "order-first"}>
          <DayMapPanel
            days={days}
            mapData={resolvedMapData}
            selectedDayIndex={dayIndex}
            travelMode={travelMode}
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

      {editor && replaceTarget && (
        <AlternativePlacePicker
          region={editor.region}
          travelDate={editor.travelDate}
          duration={editor.duration}
          onSelect={(content) => {
            editor.onReplaceItem(
              replaceTarget.dayId,
              replaceTarget.itemId,
              content,
            );
            setReplaceTarget(null);
          }}
          onClose={() => setReplaceTarget(null)}
        />
      )}
    </div>
  );
}
