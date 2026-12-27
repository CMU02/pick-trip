"use client";

import Link from "next/link";
import { useState } from "react";

import { ItineraryResult } from "@/app/itinerary/_components/ItineraryResult";
import { ShareButton } from "@/app/itinerary/_components/ShareButton";
import { DamiFace } from "@/components/DamiFace";
import { LoginPrompt } from "@/components/LoginPrompt";
import {
  CARD_CLASS,
  FOCUS_CLASS,
  SMALL_BUTTON_CLASS,
} from "@/components/surfaceStyles";
import { useAuth } from "@/hooks/useAuth";
import { useItineraryMapSnapshots } from "@/hooks/useItineraryMapSnapshots";
import { useSavedItineraries } from "@/hooks/useSavedItineraries";
import { parseApiError } from "@/lib/errors";
import {
  formatDayDate,
  formatDistanceKm,
  formatDuration,
  sumRouteTravel,
} from "@/lib/itinerary";
import { coversDays, fromSnapshot } from "@/lib/itineraryMapSnapshot";
import { cn } from "@/lib/utils";
import { getItinerary } from "@/services/itineraryService";
import type { ItineraryResponse } from "@/types/itinerary";
import type { ItineraryMapData } from "@/types/map";
import { REGION_LABELS } from "@/types/region";

type DetailState =
  | { status: "loading" }
  | { status: "loaded"; data: ItineraryResponse }
  | { status: "error"; message: string };

// "N일 전 저장" 형태의 상대 시간.
function formatSavedAgo(savedAt: number) {
  const days = Math.floor((Date.now() - savedAt) / 86400000);
  if (days <= 0) return "오늘";
  return `${days}일 전`;
}

// 지난해 일정도 남아 있어 연도까지 적는다. 날짜로 읽을 수 없으면 그대로 둔다.
function formatTravelDate(travelDate: string) {
  const day = formatDayDate(travelDate);
  return day ? `${travelDate.slice(0, 4)}년 ${day}` : travelDate;
}

// 저장된 일정과 맞는 스냅샷만 쓴다. 예전에 순서를 바꿔 저장한 일정에는 바꾸기 전
// 스냅샷이 남아 있을 수 있고, 맞지 않으면 화면이 새로 조회한다.
function currentMapData(
  detail: DetailState | undefined,
  snapshot: unknown,
): ItineraryMapData | null {
  if (detail?.status !== "loaded") return null;
  const mapData = fromSnapshot(snapshot);
  return mapData && coversDays(mapData.days, detail.data.days) ? mapData : null;
}

// 펼친 행 메타 끝에 붙는 "N곳 · N.Nkm" — 전체 장소 수 · 전체 이동 거리.
// 지도 스냅샷(route 있는 날만 합산)이 있을 때만 값을 낸다. 스냅샷이 없거나
// 어떤 날도 route가 없으면 null(=렌더 안 함) — 직선거리로 대체하지 않는다.
function totalTravelMeta(
  detail: DetailState | undefined,
  mapData: ItineraryMapData | null,
): string | null {
  if (detail?.status !== "loaded" || !mapData) return null;
  const travel = sumRouteTravel(mapData.days);
  if (!travel) return null;
  const km = formatDistanceKm(travel.km);
  if (!km) return null;
  const totalPlaces = detail.data.days.reduce(
    (sum, day) => sum + day.items.length,
    0,
  );
  return `${totalPlaces}곳 · ${km}`;
}

export function SavedItinerariesList() {
  const { items, remove } = useSavedItineraries();
  const { snapshots, removeSnapshot } = useItineraryMapSnapshots();
  const { status, runAuthed } = useAuth();
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [details, setDetails] = useState<Record<string, DetailState>>({});

  async function fetchDetail(itineraryId: string) {
    setDetails((prev) => ({ ...prev, [itineraryId]: { status: "loading" } }));
    try {
      const data = await runAuthed((token) => getItinerary(itineraryId, token));
      setDetails((prev) => ({
        ...prev,
        [itineraryId]: { status: "loaded", data },
      }));
    } catch (err) {
      setDetails((prev) => ({
        ...prev,
        [itineraryId]: { status: "error", message: parseApiError(err).message },
      }));
    }
  }

  function handleToggle(itineraryId: string) {
    if (expandedId === itineraryId) {
      setExpandedId(null);
      return;
    }
    setExpandedId(itineraryId);
    if (!details[itineraryId] || details[itineraryId].status === "error") {
      void fetchDetail(itineraryId);
    }
  }

  if (items.length === 0 && status === "loading") {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        불러오는 중이에요
      </p>
    );
  }

  if (items.length === 0 && status === "unauthenticated") {
    return (
      <LoginPrompt
        text="로그인하면 이 브라우저에서 저장한 일정이 보여요"
        next="/itineraries"
      />
    );
  }

  if (items.length === 0) {
    return (
      <div
        className={cn(
          CARD_CLASS,
          "flex flex-col items-center gap-4 px-5 py-16 text-center",
        )}
      >
        <DamiFace className="size-20 rounded-full" />
        <p className="text-[15px] text-muted-foreground">
          아직 저장한 일정이 없어요
        </p>
        <Link href="/explore" className={SMALL_BUTTON_CLASS}>
          콘텐츠 둘러보기
        </Link>
      </div>
    );
  }

  return (
    <ul className="flex flex-col gap-4">
      {items.map((item) => {
        const isExpanded = expandedId === item.itineraryId;
        const detail = details[item.itineraryId];
        const mapData = currentMapData(detail, snapshots[item.itineraryId]);
        const travelMeta = totalTravelMeta(detail, mapData);

        return (
          // 펼친 영역의 지도가 lg:sticky로 스크롤을 따라가야 하는데, 조상에
          // overflow:hidden이 있으면 sticky가 무효화된다. 그래서 카드에서 뺀다.
          <li
            key={item.itineraryId}
            className={cn(CARD_CLASS, "overflow-visible")}
          >
            <div className="flex flex-wrap items-center gap-x-6 gap-y-3 px-5 py-5 md:px-6">
              <div className="min-w-0 flex-1 basis-64">
                <h2 className="text-lg leading-7 font-semibold">
                  {item.title}
                </h2>
                <ul className="mt-0.5 flex flex-wrap gap-x-3 text-sm leading-5 text-muted-foreground tabular-nums">
                  <li>{REGION_LABELS[item.region]}</li>
                  <li>{formatTravelDate(item.travelDate)}</li>
                  <li>{formatDuration(item.duration)}</li>
                  <li>{formatSavedAgo(item.savedAt)} 저장</li>
                  {travelMeta && (
                    <li className="font-medium text-foreground">
                      {travelMeta}
                    </li>
                  )}
                </ul>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    remove(item.itineraryId);
                    removeSnapshot(item.itineraryId);
                  }}
                  className={cn(
                    "inline-flex h-8 items-center rounded-md px-2 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-destructive max-md:h-11 max-md:-ml-2 pointer-coarse:h-11",
                    FOCUS_CLASS,
                  )}
                >
                  목록에서 지우기
                </button>
                {/* 펼치지 않아도(보기 클릭 전에도) 바로 공유할 수 있게, 상세를
                    기다리지 않고 요약에 있는 itineraryId로 곧장 만든다. */}
                <ShareButton
                  itineraryId={item.itineraryId}
                  linkBoxClassName="w-64 max-w-full"
                />
                <button
                  type="button"
                  aria-expanded={isExpanded}
                  onClick={() => handleToggle(item.itineraryId)}
                  className={SMALL_BUTTON_CLASS}
                >
                  {isExpanded ? "접기" : "보기"}
                </button>
              </div>
            </div>

            {isExpanded && (
              <div className="border-t border-border px-5 py-6 md:px-6">
                {detail?.status === "loading" && (
                  <p role="status" className="text-sm text-muted-foreground">
                    불러오는 중이에요
                  </p>
                )}
                {detail?.status === "error" && (
                  <div className="flex flex-wrap items-center gap-3">
                    <p role="alert" className="text-sm text-destructive">
                      {detail.message}
                    </p>
                    <button
                      type="button"
                      onClick={() => fetchDetail(item.itineraryId)}
                      className={SMALL_BUTTON_CLASS}
                    >
                      다시 시도
                    </button>
                  </div>
                )}
                {detail?.status === "loaded" && (
                  <ItineraryResult
                    data={detail.data}
                    mapData={mapData ?? undefined}
                    dayHeading="h3"
                  />
                )}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
