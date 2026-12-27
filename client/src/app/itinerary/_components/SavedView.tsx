"use client";

import { useEffect, useRef } from "react";

import { Button } from "@/components/ui/button";
import { useGenerateItinerary } from "@/hooks/useGenerateItinerary";
import { useItineraryMapData } from "@/hooks/useItineraryMapData";
import { withEmptyDays } from "@/lib/itineraryEdit";
import { useItineraryDraftStore } from "@/stores/itineraryDraftStore";
import { showNotice } from "@/stores/noticeStore";
import type { Day, ItineraryResponse } from "@/types/itinerary";

import { formatTripTravel, isEditedDay } from "../_lib/itinerarySummary";
import { useMapSnapshot } from "../_lib/useMapSnapshot";
import { ActionBar } from "./ActionBar";
import { ItineraryColumn } from "./ItineraryColumn";
import { SaveError } from "./SaveError";
import { SaveFirstShareButton } from "./SaveFirstShareButton";
import { ShareButton } from "./ShareButton";

const NO_PLACES = "저장할 장소가 없어요";

const hasAnyPlace = (days: Day[]) => days.some((day) => day.items.length > 0);

// 서버가 짠 날에는 이동 합계가 늘 있고, 고친 날만 비워 보낸다. 그래서 저장한 뒤에도
// 시각이 어림값인 날을 알 수 있다.
const wasEdited = ({ items, totalTravelMinutes }: Day) =>
  items.length > 1 && typeof totalTravelMinutes !== "number";

/** 저장한 일정. 고친 것은 저장할 때까지 스토어에 남는다. */
export function SavedView({ data }: { data: ItineraryResponse }) {
  const { itineraryId, region, travelDate, duration } = data;
  const savedEdit = useItineraryDraftStore((s) => s.savedEdit);
  const isSaving = useItineraryDraftStore((s) => s.isSavingChanges);
  const request = useItineraryDraftStore((s) => s.request);
  const { saveChanges, saveError } = useGenerateItinerary();
  const isShownRef = useRef(false);
  const bannerRef = useRef<HTMLParagraphElement>(null);
  const saveButtonRef = useRef<HTMLButtonElement>(null);
  const timetableRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    isShownRef.current = true;
    return () => {
      isShownRef.current = false;
    };
  }, []);

  const days = withEmptyDays(savedEdit ?? data.days, duration);
  const mapData = useItineraryMapData(days);
  const keepSnapshot = useMapSnapshot(mapData);
  const hasPlaces = hasAnyPlace(days);
  const isUnsaved = savedEdit !== null;

  async function handleSave() {
    const { turn } = useItineraryDraftStore.getState();
    const saved = await saveChanges();
    if (saved) {
      keepSnapshot(saved);
      showNotice("변경사항을 저장했어요");
      const { activeElement, body } = document;
      if (activeElement === body || activeElement === saveButtonRef.current) {
        // 누른 버튼은 꺼졌다.
        bannerRef.current?.focus({ preventScroll: true });
      }
      return;
    }
    // 오류 문구는 이 화면에만 있다. 떠난 뒤에 실패하면 저장된 줄 안다.
    const now = useItineraryDraftStore.getState();
    const hasFailed =
      now.turn === turn && now.savedEdit !== null && !now.isSavingChanges;
    if (hasFailed && !isShownRef.current) {
      showNotice(
        "바꾼 내용을 저장하지 못했어요. 일정 화면에서 다시 저장해 주세요.",
      );
    }
  }

  function handleShare() {
    if (!hasPlaces) {
      showNotice(NO_PLACES);
      return;
    }
    showNotice("공유하려면 먼저 바꾼 내용을 저장해 주세요", {
      label: "저장",
      // 알림이 떠 있는 동안 모두 뺐을 수 있다.
      onAction: () => {
        const { savedEdit: now } = useItineraryDraftStore.getState();
        if (now && hasAnyPlace(now)) void handleSave();
      },
    });
  }

  return (
    <ItineraryColumn
      trip={{
        region,
        travelDate,
        duration,
        companions: request?.companions ?? [],
      }}
      days={days}
      isEditedDay={(day) => isEditedDay(day, data.days) || wasEdited(day)}
      timetableRef={timetableRef}
      mapData={mapData}
      travel={formatTripTravel(days, mapData.days, "CAR")}
      isLocked={isSaving}
      share={
        <>
          {isUnsaved && (
            <SaveFirstShareButton isDisabled={isSaving} onClick={handleShare} />
          )}
          {/* 만들어 둔 링크를 잃지 않게 감추기만 한다. */}
          <div
            hidden={isUnsaved}
            className={isUnsaved ? undefined : "contents"}
          >
            <ShareButton itineraryId={itineraryId} linkBoxClassName="w-full" />
          </div>
        </>
      }
      banner={
        <p
          ref={bannerRef}
          role="status"
          tabIndex={-1}
          className="text-sm leading-5 font-medium outline-none"
        >
          {isUnsaved
            ? "저장하지 않은 변경이 있어요. 변경사항을 저장해야 일정에 남아요."
            : "일정을 저장했어요. 순서를 바꾸거나 다른 곳으로 바꿀 수 있어요."}
        </p>
      }
      actionBar={
        <ActionBar
          notice={
            <>
              {saveError && <SaveError error={saveError} />}
              {!hasPlaces && (
                <p className="text-sm text-muted-foreground">{NO_PLACES}</p>
              )}
            </>
          }
        >
          <Button
            ref={saveButtonRef}
            type="button"
            className="flex-1"
            variant={isUnsaved ? "default" : "outline"}
            disabled={!isUnsaved || isSaving || !hasPlaces}
            onClick={() => void handleSave()}
          >
            {isSaving ? "저장 중..." : "변경사항 저장"}
          </Button>
        </ActionBar>
      }
    />
  );
}
