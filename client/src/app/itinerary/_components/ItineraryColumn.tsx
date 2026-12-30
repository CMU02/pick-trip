"use client";

import { ArrowLeft01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import Link from "next/link";
import {
  type ReactNode,
  type RefObject,
  useEffect,
  useMemo,
  useState,
} from "react";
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
import { hasUnknownTravel, withTravel } from "@/lib/itineraryTravel";
import { cn } from "@/lib/utils";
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
  tripTravel,
} from "../_lib/itinerarySummary";
import { timeNoteOf } from "../_lib/legLabels";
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
  mapData: ItineraryMapData;
  // 지도에 놓을 장면의 주인.
  owner: "itinerary" | "trip";
  selectedDay: number;
  onSelectDay: (index: number) => void;
  // 없으면 보기만 한다.
  onEdit?: (change: (days: Day[]) => Day[]) => void;
  // 이동 수단이 남지 않은 옛 일정은 비운다. 자동차로 본다.
  travelMode?: TravelMode;
  // 제목 아래에 적을 여행 전체의 이동 한 줄. heading을 주면 쓰지 않는다.
  travel?: string | null;
  walkingMinutes?: number | null;
  startContentId?: string;
  // 저장하는 동안에는 고치지 못한다.
  isLocked: boolean;
  // 맨 위 줄. 있으면 홈 링크와 공유 대신 이것만 둔다.
  topRow?: ReactNode;
  // 홈 링크 옆의 공유. 없으면 그 줄을 두지 않는다.
  share?: ReactNode;
  // 없으면 "하동 1박 2일 일정"이다.
  heading?: ReactNode;
  banner?: ReactNode;
  actionBar: ReactNode;
  // 누른 버튼이 사라질 때 초점을 받을 시간표.
  timetableRef: RefObject<HTMLDivElement | null>;
}

type PickerTarget =
  | { kind: "add"; day: Day }
  | { kind: "replace"; day: Day; item: Item };

/** 맨 위 줄에서 앞 화면으로 돌아가는 링크나 버튼. */
export const TOP_LINK_CLASS = cn(
  "-ml-1.5 inline-flex min-h-8 items-center gap-1 rounded-md pr-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50 max-md:min-h-11 pointer-coarse:min-h-11",
  FOCUS_CLASS,
);

/** 저장 전과 후가 함께 쓰는 왼쪽 열. 고른 날의 시간표를 보이거나 고치고, 같은 날을 지도에 놓는다. */
export function ItineraryColumn({
  trip,
  days,
  mapData,
  owner,
  selectedDay,
  onSelectDay,
  onEdit,
  travelMode: knownMode,
  travel = null,
  walkingMinutes,
  startContentId,
  isLocked,
  topRow,
  share,
  heading,
  banner,
  actionBar,
  timetableRef,
}: ItineraryColumnProps) {
  const { region, travelDate, duration, companions } = trip;
  const travelMode = knownMode ?? "CAR";
  const selectedPin = useMapStageStore((s) => s.selectedId);
  const [picker, setPicker] = useState<PickerTarget | null>(null);

  const dayIndex = Math.max(0, Math.min(selectedDay, days.length - 1));
  const rawDay = days[dayIndex];
  const mapDaysByIndex = new Map(mapData.days.map((d) => [d.dayIndex, d]));
  const mapDay = mapDaysByIndex.get(rawDay.dayIndex);
  // 그릴 때마다 새 값이면 지도 장면을 다시 놓는다.
  const day = useMemo(
    () => withTravel(rawDay, mapDay, travelMode),
    [rawDay, mapDay, travelMode],
  );
  const timedDays = days.map((d) =>
    withTravel(d, mapDaysByIndex.get(d.dayIndex), travelMode),
  );
  const places = useItemPlaces(day);
  const isLocating = mapData.status === "loading";

  useEffect(() => {
    useMapStageStore.getState().setScene(
      buildDayScene({
        owner,
        region,
        day,
        mapDay,
        places,
        isLoading: isLocating,
      }),
    );
  }, [owner, region, day, mapDay, places, isLocating]);

  useEffect(() => {
    if (selectedPin === null) return;
    timetableRef.current
      ?.querySelector(`[data-pin-card="${CSS.escape(selectedPin)}"]`)
      ?.scrollIntoView?.({ block: "nearest" });
  }, [selectedPin, timetableRef]);

  function handleRemove(dayId: string, itemId: string) {
    flushSync(() => onEdit?.((now) => removeItem(now, dayId, itemId)));
    useMapStageStore.getState().hover(null);
    // 누른 버튼이 사라져 키보드와 낭독기가 화면 처음으로 밀려나지 않게 한다.
    timetableRef.current?.focus({ preventScroll: true });
  }

  function handlePick(target: PickerTarget, content: Content) {
    const { dayId } = target.day;
    onEdit?.((now) =>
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

  const isTravelUnknown = days.some((d) =>
    hasUnknownTravel(d, mapDaysByIndex.get(d.dayIndex)),
  );
  const placeCount = days.reduce((sum, d) => sum + d.items.length, 0);
  const travelSummary = tripTravel(timedDays, mapData.days, knownMode);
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
        {topRow ? (
          <div className="mb-3">{topRow}</div>
        ) : (
          share && (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <HomeLink />
              {share}
            </div>
          )
        )}
        {heading ?? (
          <PageHeading
            title={`${REGION_LABELS[region]} ${formatDuration(duration)} 일정`}
            description={formatTripMeta(travelDate, days, travel)}
          />
        )}
        {banner && (
          <div className="mt-5 flex flex-col gap-3 empty:hidden">{banner}</div>
        )}
        <div className="mt-6">
          <DayTabs
            days={days}
            mapDaysByIndex={mapDaysByIndex}
            selectedIndex={dayIndex}
            onSelect={onSelectDay}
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
            travelMode={knownMode}
            timeNote={timeNoteOf(rawDay, mapDay, travelMode)}
            isDisabled={isLocked}
            isMapLinked
            // 같은 장소를 나중에 다시 들러도 첫날에만 출발이라고 적는다.
            startContentId={dayIndex === 0 ? startContentId : undefined}
            {...(onEdit && {
              onMoveItem: (dayId, itemId, direction) =>
                onEdit((now) => moveItem(now, dayId, itemId, direction)),
              onRemoveItem: handleRemove,
              onTogglePinned: (dayId, itemId) =>
                onEdit((now) => togglePinned(now, dayId, itemId)),
              onOpenReplacePicker: openReplacePicker,
              onAddPlace: () => setPicker({ kind: "add", day }),
            })}
          />
        </div>
        <DayRouteInfo
          mapDay={mapDay}
          travelMode={travelMode}
          hasAnyRoute={mapData.days.some((d) => d.route)}
          canReorder={onEdit !== undefined}
        />
        <TripSummary
          regions={[region]}
          startDate={travelDate}
          nights={duration}
          companions={companions}
          items={[]}
          showItemList={false}
          itemCount={placeCount}
          days={timedDays}
          travelSummary={{
            ...travelSummary,
            // 기준이 다른 거리가 두 번 나오면 어느 쪽이 맞는지 알 수 없다.
            totalKm: hasDistance ? null : travelSummary.totalKm,
          }}
          departureTime={days[0]?.items[0]?.startTime ?? null}
          walkingMinutes={walkingMinutes}
        />
        {hasDistance && <TripDistanceCard {...distance} />}
        {isTravelUnknown && (
          <p className="mt-3 text-[13px] text-muted-foreground">
            이동 시간을 모르는 구간이 있어 총 이동 시간을 적지 않았어요
          </p>
        )}
      </div>
      {actionBar}

      {onEdit && picker && (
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
    <Link href="/dashboard" className={TOP_LINK_CLASS}>
      <HugeiconsIcon icon={ArrowLeft01Icon} size={18} strokeWidth={2} />
      홈으로 가기
    </Link>
  );
}
