"use client";

import { ArrowLeft01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import Link from "next/link";
import { type ReactNode, type RefObject, useEffect, useState } from "react";
import { flushSync } from "react-dom";

import { PageHeading } from "@/components/PageHeading";
import { FOCUS_CLASS } from "@/components/surfaceStyles";
import { formatDuration } from "@/lib/itinerary";
import {
  addItem,
  moveItem,
  removeItem,
  replaceItem,
  togglePinned,
} from "@/lib/itineraryEdit";
import { cn } from "@/lib/utils";
import { useItineraryDraftStore } from "@/stores/itineraryDraftStore";
import { useMapStageStore } from "@/stores/mapStageStore";
import type { Content } from "@/types/content";
import type { Day, Item, TravelMode } from "@/types/itinerary";
import type { ItineraryMapData } from "@/types/map";
import { REGION_LABELS, type Region } from "@/types/region";
import type { CompanionCondition } from "@/types/travel-condition";

import { buildDayScene } from "../_lib/itineraryScene";
import {
  formatTripMeta,
  hasAllRoutes,
  lastPlaceNear,
  serverTravel,
} from "../_lib/itinerarySummary";
import { useItemPlaces } from "../_lib/useItemPlaces";
import { DayCard } from "./DayCard";
import { DayRouteInfo } from "./DayRouteInfo";
import { DayTabs } from "./DayTabs";
import { PlacePicker } from "./PlacePicker";
import { TripDistanceCard, tripDistance } from "./TripDistanceCard";
import { TripSummary } from "./TripSummary";

interface ItineraryColumnProps {
  trip: {
    region: Region;
    travelDate: string;
    duration: number;
    companions: CompanionCondition[];
  };
  // 장소가 없는 날까지 여행 일수만큼.
  days: Day[];
  // 고쳐서 시각이 어림값인 날인지.
  isEditedDay: (day: Day) => boolean;
  mapData: ItineraryMapData;
  travelMode?: TravelMode;
  // 여행 전체의 이동 한 줄.
  travel: string | null;
  walkingMinutes?: number | null;
  startContentId?: string;
  // 저장하는 동안에는 고치지 못한다.
  isLocked: boolean;
  // 홈 링크 옆의 공유. 없으면 그 줄을 두지 않는다.
  share?: ReactNode;
  banner?: ReactNode;
  actionBar: ReactNode;
  // 누른 버튼이 사라질 때 초점을 받을 시간표.
  timetableRef: RefObject<HTMLDivElement | null>;
}

type PickerTarget =
  | { kind: "add"; day: Day }
  | { kind: "replace"; day: Day; item: Item };

const edit = (change: (days: Day[]) => Day[]) =>
  useItineraryDraftStore.getState().edit(change);

/** 저장 전과 후가 함께 쓰는 왼쪽 열. 고른 날의 시간표를 고치고, 같은 날을 지도에 놓는다. */
export function ItineraryColumn({
  trip,
  days,
  isEditedDay,
  mapData,
  travelMode = "CAR",
  travel,
  walkingMinutes,
  startContentId,
  isLocked,
  share,
  banner,
  actionBar,
  timetableRef,
}: ItineraryColumnProps) {
  const { region, travelDate, duration, companions } = trip;
  const selectedIndex = useItineraryDraftStore((s) => s.selectedDay);
  const selectDay = useItineraryDraftStore((s) => s.selectDay);
  const selectedPin = useMapStageStore((s) => s.selectedId);
  const [picker, setPicker] = useState<PickerTarget | null>(null);

  const dayIndex = Math.max(0, Math.min(selectedIndex, days.length - 1));
  const day = days[dayIndex];
  const mapDaysByIndex = new Map(mapData.days.map((d) => [d.dayIndex, d]));
  const mapDay = mapDaysByIndex.get(day.dayIndex);
  const places = useItemPlaces(day);
  const isLocating = mapData.status === "loading";

  useEffect(() => {
    useMapStageStore
      .getState()
      .setScene(
        buildDayScene({ region, day, mapDay, places, isLoading: isLocating }),
      );
  }, [region, day, mapDay, places, isLocating]);

  useEffect(() => {
    if (selectedPin === null) return;
    timetableRef.current
      ?.querySelector(`[data-pin-card="${CSS.escape(selectedPin)}"]`)
      ?.scrollIntoView?.({ block: "nearest" });
  }, [selectedPin, timetableRef]);

  function handleRemove(dayId: string, itemId: string) {
    flushSync(() => edit((now) => removeItem(now, dayId, itemId)));
    useMapStageStore.getState().hover(null);
    // 누른 버튼이 사라져 키보드와 낭독기가 화면 처음으로 밀려나지 않게 한다.
    timetableRef.current?.focus({ preventScroll: true });
  }

  function handlePick(target: PickerTarget, content: Content) {
    const { dayId } = target.day;
    edit((now) =>
      target.kind === "replace"
        ? replaceItem(now, dayId, target.item.itemId, content)
        : addItem(now, dayId, content, `added-${Date.now()}-${content.id}`),
    );
    setPicker(null);
  }

  function openReplacePicker(_dayId: string, itemId: string) {
    const item = day.items.find((i) => i.itemId === itemId);
    if (item) setPicker({ kind: "replace", day, item });
  }

  const isEdited = days.some(isEditedDay);
  const placeCount = days.reduce((sum, d) => sum + d.items.length, 0);
  const travelSummary = serverTravel(days);
  // 자동차는 길찾기, 대중교통은 서버 값으로 더한다. 한 날이라도 모르면 전체보다 짧다.
  const canSumDistance =
    travelMode === "CAR"
      ? hasAllRoutes(mapData.days)
      : travelSummary.totalKm !== null;
  const distance = { mapDays: mapData.days, days, travelMode };
  const hasDistance = canSumDistance && tripDistance(distance) !== null;

  return (
    <div className="flex flex-1 flex-col px-4 pt-6 md:px-8 lg:px-6 xl:px-10">
      <div className="mx-auto w-full max-w-[720px] pb-10">
        {share && (
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <HomeLink />
            {share}
          </div>
        )}
        <PageHeading
          title={`${REGION_LABELS[region]} ${formatDuration(duration)} 일정`}
          description={formatTripMeta(travelDate, days, travel)}
        />
        {banner && (
          <div className="mt-5 flex flex-col gap-3 empty:hidden">{banner}</div>
        )}
        <div className="mt-6">
          <DayTabs
            days={days}
            mapDaysByIndex={mapDaysByIndex}
            selectedIndex={dayIndex}
            onSelect={selectDay}
          />
        </div>
        <div
          ref={timetableRef}
          tabIndex={-1}
          className={cn("outline-none", days.length > 1 && "pt-6")}
        >
          <DayCard
            // 날을 옮기면 뺄지 묻던 것을 거둔다.
            key={day.dayId}
            day={day}
            mapDay={mapDay}
            places={places}
            travelMode={travelMode}
            isEdited={day.items.length > 0 && isEditedDay(day)}
            isDisabled={isLocked}
            isMapLinked
            // 같은 장소를 나중에 다시 들러도 첫날에만 출발이라고 적는다.
            startContentId={dayIndex === 0 ? startContentId : undefined}
            onMoveItem={(dayId, itemId, direction) =>
              edit((now) => moveItem(now, dayId, itemId, direction))
            }
            onRemoveItem={handleRemove}
            onTogglePinned={(dayId, itemId) =>
              edit((now) => togglePinned(now, dayId, itemId))
            }
            onOpenReplacePicker={openReplacePicker}
            onAddPlace={() => setPicker({ kind: "add", day })}
          />
        </div>
        <DayRouteInfo
          mapDay={mapDay}
          travelMode={travelMode}
          hasAnyRoute={mapData.days.some((d) => d.route)}
          canReorder
        />
        <TripSummary
          regions={[region]}
          startDate={travelDate}
          nights={duration}
          companions={companions}
          items={[]}
          showItemList={false}
          itemCount={placeCount}
          days={days}
          travelSummary={{
            ...travelSummary,
            // 기준이 다른 거리가 두 번 나오면 어느 쪽이 맞는지 알 수 없다.
            totalKm: hasDistance ? null : travelSummary.totalKm,
          }}
          departureTime={days[0]?.items[0]?.startTime ?? null}
          walkingMinutes={isEdited ? null : walkingMinutes}
        />
        {hasDistance && <TripDistanceCard {...distance} />}
        {isEdited && (
          <p className="mt-3 text-[13px] text-muted-foreground">
            일정을 바꿔 이동 시간을 다시 계산해야 해요
          </p>
        )}
      </div>
      {actionBar}

      {picker && (
        <PlacePicker
          title={
            picker.kind === "replace"
              ? "다른 곳으로 바꾸기"
              : `${picker.day.dayIndex}일차에 장소 더하기`
          }
          actionLabel={picker.kind === "replace" ? "바꾸기" : "더하기"}
          region={region}
          near={
            picker.kind === "replace"
              ? picker.item.contentId
              : lastPlaceNear(days, picker.day)
          }
          category={
            picker.kind === "replace"
              ? places[picker.item.contentId]?.category
              : undefined
          }
          excludeIds={days.flatMap((d) => d.items.map((i) => i.contentId))}
          onSelect={(content) => handlePick(picker, content)}
          onClose={() => setPicker(null)}
        />
      )}
    </div>
  );
}

function HomeLink() {
  return (
    <Link
      href="/dashboard"
      className={cn(
        "-ml-1.5 inline-flex min-h-8 items-center gap-1 rounded-md pr-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground max-md:min-h-11 pointer-coarse:min-h-11",
        FOCUS_CLASS,
      )}
    >
      <HugeiconsIcon icon={ArrowLeft01Icon} size={18} strokeWidth={2} />
      홈으로 가기
    </Link>
  );
}
