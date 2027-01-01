"use client";

import { ArrowLeft01Icon, PencilEdit02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";

import { ActionBar } from "@/app/itinerary/_components/ActionBar";
import { AiItineraryNotice } from "@/app/itinerary/_components/AiItineraryNotice";
import {
  ItineraryColumn,
  TOP_LINK_CLASS,
} from "@/app/itinerary/_components/ItineraryColumn";
import { SaveError } from "@/app/itinerary/_components/SaveError";
import { hasAnyPlace, NO_PLACES } from "@/app/itinerary/_lib/itinerarySummary";
import { LinkPendingSpinner } from "@/components/LinkPending";
import { Button } from "@/components/ui/button";
import { useModifyItinerary } from "@/hooks/useItineraries";
import { useTripMapData } from "@/hooks/useTripMapData";
import { type ParsedApiError, parseApiError } from "@/lib/errors";
import { withEmptyDays } from "@/lib/itineraryEdit";
import { markStayOnly } from "@/lib/itineraryTravel";
import { formatTripLine } from "@/lib/savedTrips";
import { dismissNotice, showNotice } from "@/stores/noticeStore";
import { useTripEditStore } from "@/stores/tripEditStore";
import type { Day, ItineraryResponse } from "@/types/itinerary";

import { ShareTripButton } from "../../_components/ShareTripButton";
import { TripTitle } from "./TripTitle";

/** 저장할 것이 있는지 견줄 값. 순서, 장소, 고정만 본다. */
const contentsOf = (days: Day[]) =>
  JSON.stringify(
    days
      .filter((day) => day.items.length > 0)
      .map(({ dayIndex, items }) => [
        dayIndex,
        items.map(({ contentId, pinned }) => [contentId, Boolean(pinned)]),
      ]),
  );

/** 저장한 일정을 보거나 고친다. 고치던 것은 저장하거나 취소할 때까지 스토어에 남는다. */
export function TripView({ data }: { data: ItineraryResponse }) {
  const { itineraryId, title, region, travelDate, duration } = data;
  const travelMode = data.travelMode ?? undefined;
  const router = useRouter();
  const edit = useTripEditStore((s) => s.edits[itineraryId]);
  const isSaving = useTripEditStore((s) => s.saving.includes(itineraryId));
  const { begin, change, discard, restore } = useTripEditStore.getState();
  const { saveDays } = useModifyItinerary();
  const [selectedDay, setSelectedDay] = useState(0);
  const [isReported, setIsReported] = useState(false);
  const [saveError, setSaveError] = useState<ParsedApiError | null>(null);

  const isEditing = edit !== undefined;
  const savedDays = useMemo(() => markStayOnly(data.days), [data.days]);
  const days = withEmptyDays(edit ?? savedDays, duration);
  const mapData = useTripMapData(itineraryId, days, !isEditing);
  const hasPlaces = hasAnyPlace(days);
  const isChanged = isEditing && contentsOf(edit) !== contentsOf(data.days);
  const placeCount = days.reduce((sum, day) => sum + day.items.length, 0);

  const isShownRef = useRef(false);
  const timetableRef = useRef<HTMLDivElement>(null);
  const stopButtonRef = useRef<HTMLButtonElement>(null);
  const editButtonRef = useRef<HTMLButtonElement>(null);
  const saveButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    isShownRef.current = true;
    return () => {
      isShownRef.current = false;
    };
  }, []);

  // 누른 버튼이 사라졌거나 꺼졌을 때만 초점을 옮긴다. 그사이 다른 곳을 보고 있으면
  // 그대로 둔다.
  const mode = isSaving ? "saving" : isEditing ? "editing" : "view";
  const modeRef = useRef(mode);
  useEffect(() => {
    const before = modeRef.current;
    modeRef.current = mode;
    if (before === mode || document.activeElement !== document.body) return;
    let target = editButtonRef;
    if (mode === "editing") {
      target = before === "saving" ? saveButtonRef : stopButtonRef;
    }
    target.current?.focus({ preventScroll: true });
  }, [mode]);

  const openTrip = () => router.push(`/itineraries/${itineraryId}`);

  function handleBegin() {
    // 버린 것을 되돌리는 알림이 남아 있으면 새로 고친 것을 덮을 수 있다.
    dismissNotice();
    setSaveError(null);
    begin(itineraryId, days);
  }

  function handleStop() {
    setSaveError(null);
    const dropped = discard(itineraryId);
    if (!dropped || !isChanged) return;
    showNotice("바꾼 내용을 버렸어요", {
      label: "되돌리기",
      onAction: () => {
        restore(itineraryId, dropped);
        // 그사이 다른 화면으로 갔으면 되돌린 것이 보이지 않는다.
        if (!isShownRef.current) openTrip();
      },
    });
  }

  async function handleSave() {
    setSaveError(null);
    try {
      await saveDays(itineraryId, days, travelMode);
    } catch (err) {
      if (isShownRef.current) {
        setSaveError(parseApiError(err));
        return;
      }
      // 로그아웃했거나 다른 회원이 되어 고치던 것까지 비워졌으면 알리지 않는다.
      if (!useTripEditStore.getState().edits[itineraryId]) return;
      showNotice(
        "바꾼 내용을 저장하지 못했어요. 저장한 일정에서 다시 저장해 주세요.",
        {
          label: "열기",
          onAction: openTrip,
        },
      );
      return;
    }
    showNotice("변경사항을 저장했어요");
  }

  return (
    <ItineraryColumn
      // 응답에는 동행이 없다.
      trip={{ region, travelDate, duration, companions: [] }}
      days={days}
      timetableRef={timetableRef}
      mapData={mapData}
      travelMode={travelMode}
      owner="trip"
      selectedDay={selectedDay}
      onSelectDay={setSelectedDay}
      onEdit={isEditing ? (update) => change(itineraryId, update) : undefined}
      isLocked={isSaving}
      topRow={
        isEditing ? (
          <button
            ref={stopButtonRef}
            type="button"
            disabled={isSaving}
            onClick={handleStop}
            className={TOP_LINK_CLASS}
          >
            <HugeiconsIcon icon={ArrowLeft01Icon} size={18} strokeWidth={2} />
            수정 그만두기
          </button>
        ) : (
          <Link href="/itineraries" className={TOP_LINK_CLASS}>
            <HugeiconsIcon icon={ArrowLeft01Icon} size={18} strokeWidth={2} />
            저장한 일정
            <LinkPendingSpinner />
          </Link>
        )
      }
      heading={
        <TripTitle
          // 이름 칸을 연 채 고치기 시작하면 칸을 닫는다.
          key={isEditing ? "editing" : "view"}
          itineraryId={itineraryId}
          title={title}
          description={[
            formatTripLine(data),
            placeCount > 0 && `${placeCount}곳`,
          ]
            .filter(Boolean)
            .join(" · ")}
          canRename={!isEditing}
        />
      }
      banner={
        <>
          {isEditing && (
            <p
              role="status"
              className="rounded-md bg-muted px-4 py-3 text-sm leading-5 text-muted-foreground"
            >
              고치는 중이에요. 저장해야 일정에 남아요.
            </p>
          )}
          <AiItineraryNotice
            days={days}
            isReported={isReported}
            onReported={() => setIsReported(true)}
          />
        </>
      }
      actionBar={
        <ActionBar
          notice={
            isEditing && (
              <>
                {saveError && <SaveError error={saveError} />}
                {!hasPlaces && (
                  <p className="text-sm text-muted-foreground">{NO_PLACES}</p>
                )}
              </>
            )
          }
        >
          {/* 두 묶음의 버튼이 같은 요소로 이어지면 초점이 다른 버튼에 남는다. */}
          {isEditing ? (
            <Fragment key="editing">
              <Button
                type="button"
                variant="outline"
                disabled={isSaving}
                onClick={handleStop}
              >
                취소
              </Button>
              <Button
                ref={saveButtonRef}
                type="button"
                className="flex-1"
                disabled={isSaving || !isChanged || !hasPlaces}
                onClick={() => void handleSave()}
              >
                {isSaving ? "저장 중..." : "변경사항 저장"}
              </Button>
            </Fragment>
          ) : (
            <Fragment key="view">
              <ShareTripButton
                itineraryId={itineraryId}
                title={title}
                variant="bar"
              />
              <Button
                ref={editButtonRef}
                type="button"
                variant="outline"
                className="flex-1"
                onClick={handleBegin}
              >
                <HugeiconsIcon
                  icon={PencilEdit02Icon}
                  size={16}
                  strokeWidth={2}
                />
                일정 수정
              </Button>
            </Fragment>
          )}
        </ActionBar>
      }
    />
  );
}
