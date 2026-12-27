import { Alert02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";

import {
  dayTravelLabel,
  formatDayDate,
  formatDistanceKm,
  formatTravelMinutes,
} from "@/lib/itinerary";
import type { Day, TravelMode } from "@/types/itinerary";
import type { ItineraryMapDay } from "@/types/map";
import { alignedSegments } from "../_lib/dayLegs";
import type { ItemPlaces } from "../_lib/useItemPlaces";
import { PlaceItem } from "./PlaceItem";

interface DayCardProps {
  day: Day;
  // 이 날의 지도 데이터. 지도는 따로 그리므로 여기서는 route(실도로 구간값)만
  // 쓴다 — 장소 사이 이동과 헤더 이동 합계.
  mapDay?: ItineraryMapDay;
  // 장소마다 넣을 사진과 분류.
  places?: ItemPlaces;
  heading?: "h2" | "h3";
  // 선택된 일정안의 이동수단. Kakao 실도로 길찾기는 자동차 전용이라 TRANSIT일
  // 때는 구간 이동(정밀한 leg 데이터 없음)을 숨기고 헤더 합계도 백엔드
  // 대중교통 모델 값을 쓴다. 저장된 일정 재조회처럼 이동수단을 모르는 경로는
  // 기존과 같은 CAR 기본값을 쓴다.
  travelMode?: TravelMode;
  onMoveItem?: (
    dayId: string,
    itemId: string,
    direction: "up" | "down",
  ) => void;
  onRemoveItem?: (dayId: string, itemId: string) => void;
  onTogglePinned?: (dayId: string, itemId: string) => void;
  onOpenReplacePicker?: (dayId: string, itemId: string) => void;
  onDismissAiSuggestion?: (dayId: string, itemId: string) => void;
  // 일정 생성 요청에 startContentId로 지정한 장소의 contentId. 신규 생성
  // 직후 미리보기 화면에서만 넘어온다.
  startContentId?: string;
}

export function DayCard({
  day,
  mapDay,
  places,
  heading: Heading = "h2",
  onMoveItem,
  onRemoveItem,
  onTogglePinned,
  onOpenReplacePicker,
  onDismissAiSuggestion,
  startContentId,
  travelMode = "CAR",
}: DayCardProps) {
  const dateLabel = formatDayDate(day.date);
  const segments = alignedSegments(day, mapDay, travelMode);
  const departure = day.items[0]?.startTime ?? null;

  // 이동 합계: CAR는 Kakao 길찾기(실도로) 결과 우선, 없으면 백엔드 스케줄러
  // 값. TRANSIT은 항상 백엔드 대중교통 모델 값.
  const travelLabel = dayTravelLabel(day, travelMode, mapDay);
  const facts = [
    { label: "출발", value: departure },
    {
      label: travelMode === "CAR" ? "차량 이동" : "대중교통 이동",
      value: travelLabel,
    },
    { label: "장소", value: `${day.items.length}곳` },
  ].filter((fact) => fact.value);

  const dayNotes = day.dayNotes ?? [];

  return (
    <div>
      <div className="flex flex-wrap items-baseline gap-x-2">
        {/* 백엔드는 dayIndex를 1부터 채번한다. */}
        <Heading className="text-lg leading-7 font-semibold">
          {day.dayIndex}일차
        </Heading>
        {dateLabel && (
          <p className="text-sm text-muted-foreground">{dateLabel}</p>
        )}
      </div>
      <dl className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-[13px] leading-5 tabular-nums">
        {facts.map((fact) => (
          <div key={fact.label} className="flex gap-1.5">
            <dt className="text-muted-foreground">{fact.label}</dt>
            <dd className="font-medium">{fact.value}</dd>
          </div>
        ))}
      </dl>

      {dayNotes.length > 0 && (
        <ul className="mt-3 flex flex-col gap-1.5">
          {dayNotes.map((note) => (
            <li
              key={note}
              className="flex items-start gap-2 rounded-md bg-muted px-3 py-2 text-[13px] leading-5"
            >
              <HugeiconsIcon
                icon={Alert02Icon}
                size={14}
                strokeWidth={2}
                className="mt-[3px] flex-none"
              />
              <span className="min-w-0">{note}</span>
            </li>
          ))}
        </ul>
      )}

      {day.items.length === 0 ? (
        <p className="mt-5 text-sm text-muted-foreground">
          이 날에는 아직 일정이 없어요
        </p>
      ) : (
        <ol className="mt-5">
          {day.items.map((item, index) => {
            const isLast = index === day.items.length - 1;
            const segment = isLast ? undefined : segments?.[index];
            return (
              <PlaceItem
                key={item.itemId}
                item={item}
                number={index + 1}
                place={places?.[item.contentId]}
                leg={
                  segment &&
                  `차로 ${[
                    formatTravelMinutes(
                      Math.round(segment.durationSeconds / 60),
                    ),
                    formatDistanceKm(segment.distanceMeters / 1000),
                  ]
                    .filter(Boolean)
                    .join(" · ")}`
                }
                isFirst={index === 0}
                isLast={isLast}
                isStartPoint={
                  startContentId !== undefined &&
                  index === 0 &&
                  item.contentId === startContentId
                }
                onMoveUp={
                  onMoveItem
                    ? () => onMoveItem(day.dayId, item.itemId, "up")
                    : undefined
                }
                onMoveDown={
                  onMoveItem
                    ? () => onMoveItem(day.dayId, item.itemId, "down")
                    : undefined
                }
                onRemove={
                  onRemoveItem
                    ? () => onRemoveItem(day.dayId, item.itemId)
                    : undefined
                }
                onTogglePinned={
                  onTogglePinned
                    ? () => onTogglePinned(day.dayId, item.itemId)
                    : undefined
                }
                onOpenReplacePicker={
                  onOpenReplacePicker
                    ? () => onOpenReplacePicker(day.dayId, item.itemId)
                    : undefined
                }
                onDismissAiSuggestion={
                  onDismissAiSuggestion
                    ? () => onDismissAiSuggestion(day.dayId, item.itemId)
                    : undefined
                }
              />
            );
          })}
        </ol>
      )}
    </div>
  );
}
