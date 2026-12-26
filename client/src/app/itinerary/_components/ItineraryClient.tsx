"use client";

import { ArrowLeft01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useMutation } from "@tanstack/react-query";
import Link from "next/link";
import type { ReactNode } from "react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { PageHeading } from "@/components/PageHeading";
import { FOCUS_CLASS } from "@/components/surfaceStyles";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { useBasket } from "@/hooks/useBasket";
import { useItineraryEditor } from "@/hooks/useItineraryEditor";
import { useItineraryMapData } from "@/hooks/useItineraryMapData";
import { useSavedItineraries } from "@/hooks/useSavedItineraries";
import { type ParsedApiError, parseApiError } from "@/lib/errors";
import {
  clearDaySchedule,
  formatDayDate,
  formatDistanceKm,
  formatDuration,
  formatTravelMinutes,
  hasEmptyDay,
  sumDayTravel,
  toSaveDays,
} from "@/lib/itinerary";
import {
  coversDays,
  fromSnapshot,
  toSnapshot,
} from "@/lib/itineraryMapSnapshot";
import {
  PENDING_GENERATE_OPTIONS_KEY,
  savePendingGenerateOptions,
} from "@/lib/pendingGenerate";
import { cn } from "@/lib/utils";
import {
  addBasketItem,
  getBasket,
  removeBasketItem,
  updateBasketConditions,
} from "@/services/basketService";
import { generateItinerary, saveItinerary } from "@/services/itineraryService";
import { useItineraryMapSnapshotStore } from "@/stores/itineraryMapSnapshotStore";
import type { BasketItem } from "@/types/basket";
import { BASKET_PRIORITY_TO_SERVER } from "@/types/basket";
import type {
  Day,
  ItineraryGenerateRequest,
  ItineraryGenerateResponse,
  ItineraryResponse,
  ItinerarySuggestion,
  ItineraryVariant,
  SaveItineraryRequest,
  TravelMode,
} from "@/types/itinerary";
import { ALL_TRAVEL_MODES } from "@/types/itinerary";
import type { ItineraryMapData } from "@/types/map";
import { REGION_LABELS, type Region } from "@/types/region";
import {
  COMPANION_CONDITION_TO_SERVER,
  type CompanionCondition,
} from "@/types/travel-condition";

import { createLoginPreviewScheduler } from "../_lib/loginPreviewSchedule";
import { ActionBar } from "./ActionBar";
import { AdjustmentsNotice } from "./AdjustmentsNotice";
import { CongestionSuggestions, suggestionKey } from "./CongestionSuggestions";
import { DayMapPanel, hasMapArea } from "./DayMapPanel";
import { GeneratingState } from "./GeneratingState";
import { ItineraryResult } from "./ItineraryResult";
import { PreGenerateView } from "./PreGenerateView";
import { ShareButton } from "./ShareButton";
import { TripDistanceCard, tripDistance } from "./TripDistanceCard";
import { TripSummary } from "./TripSummary";
import { UnplacedNotice } from "./UnplacedNotice";
import { VariantSelector } from "./VariantSelector";

// useItineraryMapData 를 조건부로 부를 수 없어(hooks 규칙), 지도 대상이 아닌
// 단계에서 넘길 안정된 빈 배열.
const EMPTY_DAYS: Day[] = [];

// 제목 아래에 놓는 여행 요약(출발일·장소 수·이동 합계).
// CAR는 실도로 route 합계 우선(없으면 백엔드 스케줄러 값 폴백), TRANSIT은
// Kakao route가 자동차 전용이라 항상 백엔드 대중교통 모델 값을 쓴다.
function headerMeta(
  travelDate: string,
  days: Day[],
  mapData: ItineraryMapData,
  travelMode: TravelMode,
): string[] {
  const dateLabel = formatDayDate(travelDate);
  const totalPlaces = days.reduce((sum, d) => sum + d.items.length, 0);

  const routeDays =
    travelMode === "CAR" ? mapData.days.filter((d) => d.route) : [];
  const fallback = sumDayTravel(days);
  const totalMin =
    routeDays.length > 0
      ? routeDays.reduce(
          (s, d) => s + Math.round((d.route?.totalDurationSeconds ?? 0) / 60),
          0,
        )
      : fallback.totalMinutes;
  const totalKm =
    routeDays.length > 0
      ? routeDays.reduce(
          (s, d) => s + (d.route?.totalDistanceMeters ?? 0) / 1000,
          0,
        )
      : fallback.totalKm;
  const travel = [formatTravelMinutes(totalMin), formatDistanceKm(totalKm)]
    .filter(Boolean)
    .join(" · ");
  const travelLabel = travelMode === "CAR" ? "차량 이동" : "대중교통 이동";

  return [
    dateLabel && `${dateLabel} 출발`,
    totalPlaces > 0 && `장소 ${totalPlaces}곳`,
    travel && `${travelLabel} ${travel}`,
  ].filter((part): part is string => Boolean(part));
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

// 왼쪽 시간표 / 오른쪽 화면 높이를 채우는 지도. 좁은 화면에서는 지도가 위에 낮게
// 놓인다. 일차 선택 상태는 여기서 소유하고, 시간표(children)와 지도가 같은
// 일차를 보게 한다. children은 (선택 인덱스, 선택 핸들러)를 받는 렌더 함수.
function ItineraryResultLayout({
  region,
  duration,
  travelDate,
  days,
  mapData,
  travelMode = "CAR",
  toolbar,
  banner,
  children,
  actionBar,
}: {
  region: Region;
  duration: number;
  travelDate: string;
  days: Day[];
  mapData: ItineraryMapData;
  // 선택된 일정안의 이동수단. 저장된 일정 재조회(SavedItineraryPanel)처럼
  // 이동수단을 모르는 경로는 기존과 같은 CAR 기본값을 쓴다(백엔드가 저장
  // 응답에 travelMode를 담지 않는다).
  travelMode?: TravelMode;
  // 제목 위 줄(홈으로 가기, 공유).
  toolbar?: ReactNode;
  // 제목과 시간표 사이의 안내(조정 내역, "예시"·"저장됨" 등).
  banner?: ReactNode;
  children: (
    selectedDayIndex: number,
    onSelectDay: (index: number) => void,
  ) => ReactNode;
  // 화면 아래에 붙는 주된 버튼. 저장한 뒤에는 ItineraryResult의 편집기가 그린다.
  actionBar?: ReactNode;
}) {
  const [selectedDayIndex, setSelectedDayIndex] = useState(0);
  const [isMapExpanded, setIsMapExpanded] = useState(false);
  const safeIndex =
    days.length === 0
      ? 0
      : Math.min(Math.max(selectedDayIndex, 0), days.length - 1);
  const meta = headerMeta(travelDate, days, mapData, travelMode);
  const showMap = hasMapArea(mapData);

  return (
    <div
      className={cn(
        "flex flex-col",
        showMap
          ? "lg:grid lg:grid-cols-[400px_minmax(0,1fr)] xl:grid-cols-[480px_minmax(0,1fr)]"
          : "mx-auto w-full max-w-[720px]",
      )}
    >
      <div className="flex min-h-[calc(100dvh-var(--header-h)-var(--tabbar-h))] min-w-0 flex-col px-4 pt-6 md:px-8 lg:px-6 lg:pt-9 xl:px-10">
        {toolbar && (
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            {toolbar}
          </div>
        )}
        <PageHeading
          title={`${REGION_LABELS[region]} ${formatDuration(duration)} 일정`}
        />
        <ul className="mt-2.5 flex flex-wrap gap-1.5">
          {meta.map((part) => (
            <li
              key={part}
              className="rounded-full bg-muted px-2.5 py-0.5 text-xs leading-[18px] font-medium tabular-nums"
            >
              {part}
            </li>
          ))}
        </ul>
        {banner && (
          <div className="mt-6 flex flex-col gap-3 empty:hidden">{banner}</div>
        )}
        <div className="mt-6 flex flex-1 flex-col">
          {children(safeIndex, setSelectedDayIndex)}
        </div>
        {actionBar}
      </div>
      {showMap && (
        // 제목, 시간표, 지도 순으로 읽히게 뒤에 두고, 좁은 화면에서는 보이는
        // 자리만 위로 올린다. 두 번 그리면 SDK와 상태가 중복된다.
        <div className="max-lg:order-first lg:border-l lg:border-border">
          <DayMapPanel
            days={days}
            mapData={mapData}
            selectedDayIndex={safeIndex}
            travelMode={travelMode}
            className="max-lg:border-b max-lg:border-border lg:sticky lg:top-[var(--header-h)] lg:h-[calc(100dvh-var(--header-h))]"
            heightClassName={cn(
              isMapExpanded ? "h-[60dvh]" : "h-60",
              "lg:h-full",
            )}
            expandable={{
              expanded: isMapExpanded,
              onToggle: () => setIsMapExpanded((prev) => !prev),
              buttonClassName: "lg:hidden",
            }}
          />
        </div>
      )}
    </div>
  );
}

type ItineraryPhase =
  | { status: "idle" }
  | { status: "loading" }
  | {
      status: "preview";
      data: ItineraryGenerateResponse;
      error?: ParsedApiError;
    }
  | { status: "loginPreview"; data: ItineraryGenerateResponse }
  | { status: "saving"; data: ItineraryGenerateResponse }
  | { status: "saved"; data: ItineraryResponse }
  | { status: "error"; message: string; code?: string; traceId?: string };

// variants가 아예 비어 있을 때(테스트 픽스처 등, generateItinerary는 항상
// 최소 1개를 보장한다) 결과 화면이 크래시하지 않도록 돌려줄 빈 안.
const EMPTY_VARIANT_METRICS = {
  totalTravelMinutes: null,
  totalWalkingMinutes: null,
  totalTransitCost: null,
  placeCount: null,
  unavailableReasons: {},
} as const;

// 사용자가 탭으로 고른 이동수단별 안. 인덱스가 범위를 벗어나면(예: 이전
// 생성에서 골랐던 인덱스가 새 생성의 variants 수보다 큼) 0번째로 되돌린다.
function activeVariantOf(
  data: ItineraryGenerateResponse,
  selectedIndex: number,
): ItineraryVariant {
  if (data.variants.length === 0) {
    return {
      label: "",
      travelMode: "CAR",
      title: data.title,
      days: data.days,
      adjustments: data.adjustments,
      metrics: EMPTY_VARIANT_METRICS,
    };
  }
  const clamped = Math.min(
    Math.max(selectedIndex, 0),
    data.variants.length - 1,
  );
  return data.variants[clamped];
}

// AI가 추가 제안한(addedByAi) 항목 중 사용자가 저장 전에 지운 것들을 걸러낸다.
// dismissed가 비어 있으면(가장 흔한 경우) 원본 배열을 그대로 돌려줘 불필요한
// 리렌더를 피한다. 지운 뒤에는 order를 다시 매겨 번호가 연속되게 하고,
// 그 항목이 걸치던 이동 구간이 사라졌으니 방문 시각·이동 요약도 지운다
// (clearDaySchedule) — 서버가 다시 계산해주지 않는 한 stale 값이 남는다.
function withAiItemsDismissed(days: Day[], dismissed: Set<string>): Day[] {
  if (dismissed.size === 0) return days;
  return days.map((day) => {
    const items = day.items.filter((item) => !dismissed.has(item.itemId));
    if (items.length === day.items.length) return day;
    return clearDaySchedule({
      ...day,
      items: items.map((item, i) => ({ ...item, order: i })),
    });
  });
}

// 혼잡 기반 순서변경 제안(suggestions)은 variants[0] 기준으로 계산돼 최상위에만
// 온다 — 다른 안(탭) 화면에는 적용하지 않는다. 수락한 제안만 실제로 순서를
// 바꾼다: 지정된 일차에서 붐비는 장소(contentId)와 대신 먼저 갈 장소
// (swapWithContentId)의 위치를 맞바꾸고, 순서가 달라졌으니 서버가 계산한
// 방문 시각·이동 요약은 지운다(clearDaySchedule). 서버는 재정렬하지 않으므로
// 이 처리는 전적으로 클라이언트 책임이다.
function applyAcceptedSuggestions(
  days: Day[],
  suggestions: ItinerarySuggestion[],
  acceptedKeys: Set<string>,
): Day[] {
  let result = days;
  for (const suggestion of suggestions) {
    if (!suggestion.swapWithContentId) continue;
    if (!acceptedKeys.has(suggestionKey(suggestion))) continue;
    const swapWithContentId = suggestion.swapWithContentId;
    result = result.map((day) => {
      if (day.dayIndex !== suggestion.dayIndex) return day;
      const busyIndex = day.items.findIndex(
        (item) => item.contentId === suggestion.contentId,
      );
      const swapIndex = day.items.findIndex(
        (item) => item.contentId === swapWithContentId,
      );
      if (busyIndex === -1 || swapIndex === -1) return day;

      const nextItems = [...day.items];
      [nextItems[busyIndex], nextItems[swapIndex]] = [
        nextItems[swapIndex],
        nextItems[busyIndex],
      ];
      return clearDaySchedule({
        ...day,
        items: nextItems.map((item, i) => ({ ...item, order: i })),
      });
    });
  }
  return result;
}

// 로그인 기능이 아직 구현되지 않아 generate가 401 AUTH_REQUIRED를 반환하는 동안,
// 결과 화면 UX를 확인할 수 있도록 바구니 콘텐츠로 로컬 미리보기 데이터를 만든다.
function buildLoginPreviewItinerary(
  items: BasketItem[],
  region: Region,
  startDate: string,
  nights: number,
  dayStartTimes?: (string | null)[],
): ItineraryGenerateResponse {
  const dayCount = nights + 1;
  // 백엔드는 dayIndex를 1부터 채번하므로(DayCard.tsx 참고) 미리보기도 동일하게 맞춘다.
  const days = Array.from({ length: dayCount }, (_, i) => ({
    dayId: `preview-day-${i}`,
    dayIndex: i + 1,
    items: [] as ItineraryGenerateResponse["days"][number]["items"],
  }));

  // 사용자가 시작 시각을 지정했을 때만 그 시각이 반영된 것처럼 가짜 시간대를
  // 붙인다. 지정 안 했으면 null을 주므로 시각 칸은 "·" 자리표시로 남는다.
  const nextTimeRange = createLoginPreviewScheduler(dayStartTimes);

  items.forEach((item, index) => {
    const dayIndex = index % dayCount;
    const day = days[dayIndex];
    const timeRange = nextTimeRange(dayIndex);
    day.items.push({
      itemId: `preview-item-${index}`,
      contentId: item.content.id,
      title: item.content.name,
      order: day.items.length,
      // 예시라는 안내는 시간표 위에 한 번만 둔다.
      reason: "",
      pinned: item.priority === "MUST",
      startTime: timeRange?.startTime,
      endTime: timeRange?.endTime,
    });
  });

  const adjustments: string[] = [];
  return {
    title: "미리보기 일정",
    region,
    travelDate: startDate,
    duration: nights,
    days,
    // 로컬에서 만든 가짜 데이터라 스케줄러 조정 내역이 없다.
    adjustments,
    // 로컬 목데이터라 이동수단별 안을 만들 수 없다 — 자동차 단일안 하나로
    // 맞춰 variants를 쓰는 화면(#135)도 그대로 동작하게 한다.
    variants: [
      {
        label: "자동차 힐링 루트",
        travelMode: "CAR",
        title: "미리보기 일정",
        days,
        adjustments,
        metrics: {
          totalTravelMinutes: null,
          totalWalkingMinutes: null,
          totalTransitCost: null,
          placeCount: null,
          unavailableReasons: {},
        },
      },
    ],
    suggestions: [],
  };
}

// 저장에 성공한 일정에 지도 스냅샷을 맞춘다. 지도 데이터가 덜 해석됐으면, 남아
// 있는 스냅샷이 저장된 순서와 맞을 때만 두고 아니면 지워 새로 조회하게 한다.
function syncMapSnapshot(saved: ItineraryResponse, mapData: ItineraryMapData) {
  const store = useItineraryMapSnapshotStore.getState();
  if (coversDays(mapData.days, saved.days)) {
    store.set(saved.itineraryId, toSnapshot(mapData));
    return;
  }
  store.hydrate();
  const existing = fromSnapshot(
    useItineraryMapSnapshotStore.getState().snapshots[saved.itineraryId],
  );
  if (existing && coversDays(existing.days, saved.days)) return;
  store.remove(saved.itineraryId);
}

// 저장 요청이 끝난 시점의 지도 데이터를 읽기 위한 ref. 요청을 보낸 뒤에 해석이
// 끝날 수 있다.
function useLatestMapDataRef(mapData: ItineraryMapData) {
  const ref = useRef(mapData);
  useLayoutEffect(() => {
    ref.current = mapData;
  }, [mapData]);
  return ref;
}

function SavedItineraryPanel({ data }: { data: ItineraryResponse }) {
  const editor = useItineraryEditor({
    itineraryId: data.itineraryId,
    title: data.title,
    region: data.region,
    travelDate: data.travelDate,
    duration: data.duration,
    initialDays: data.days,
  });

  const mapData = useItineraryMapData(editor.days);
  const mapDataRef = useLatestMapDataRef(mapData);
  const departureTime = editor.days[0]?.items[0]?.startTime ?? null;

  async function handleSaveChanges() {
    const saved = await editor.save();
    if (saved) syncMapSnapshot(saved, mapDataRef.current);
  }

  return (
    <ItineraryResultLayout
      region={data.region}
      duration={data.duration}
      travelDate={data.travelDate}
      days={editor.days}
      mapData={mapData}
      toolbar={
        <>
          <HomeLink />
          <ShareButton
            itineraryId={data.itineraryId}
            linkBoxClassName="w-full"
          />
        </>
      }
      banner={
        <p role="status" className="text-sm leading-5 font-medium">
          일정을 저장했어요. 순서를 바꾸거나 다른 곳으로 바꿀 수 있어요.
        </p>
      }
    >
      {(selectedDayIndex, onSelectDay) => (
        <>
          <ItineraryResult
            data={data}
            mapData={mapData}
            selectedDayIndex={selectedDayIndex}
            onSelectDay={onSelectDay}
            hideMap
            hideAdjustments
            summary={
              <>
                <TripSummary
                  regions={[data.region]}
                  startDate={data.travelDate}
                  nights={data.duration}
                  companions={[]}
                  items={[]}
                  showItemList={false}
                  itemCount={editor.days.reduce(
                    (sum, day) => sum + day.items.length,
                    0,
                  )}
                  days={editor.days}
                  // 편집 중이면 서버가 계산한 이동값이 어긋나므로 숫자 대신 안내를 둔다.
                  travelSummary={
                    editor.isDirty ? null : sumDayTravel(editor.days)
                  }
                  departureTime={departureTime}
                />
                {editor.isDirty && (
                  <p className="mt-3 text-[13px] text-muted-foreground">
                    일정을 바꿔 이동 시간을 다시 계산해야 해요
                  </p>
                )}
              </>
            }
            editor={{
              region: data.region,
              travelDate: data.travelDate,
              duration: data.duration,
              days: editor.days,
              isDirty: editor.isDirty,
              isSaving: editor.isSaving,
              saveError: editor.saveError,
              onMoveItem: editor.moveItem,
              onRemoveItem: editor.removeItem,
              onTogglePinned: editor.togglePinned,
              onReplaceItem: editor.replaceItem,
              onSave: handleSaveChanges,
            }}
          />
        </>
      )}
    </ItineraryResultLayout>
  );
}

interface ItineraryClientProps {
  regions: string;
  startDate: string;
  nights: string;
  companions: string;
  // 로그인 후 이 화면으로 되돌아온 경우 true — 바구니가 채워져 있으면 곧바로
  // 진짜 생성을 다시 시도한다.
  autoResume?: boolean;
}

export function ItineraryClient({
  regions,
  startDate,
  nights,
  companions,
  autoResume = false,
}: ItineraryClientProps) {
  const [phase, setPhase] = useState<ItineraryPhase>({ status: "idle" });
  const [titleDraft, setTitleDraft] = useState<string | null>(null);
  // 이동수단별 안(variants) 중 사용자가 선택 화면(VariantSelector)에서 고른
  // 인덱스. null이면 아직 안 골랐다는 뜻이다(안이 여러 개일 때만 가능하고,
  // 그동안은 결과 화면을 그리지 않는다). 안이 1개뿐이면 고를 필요가 없어
  // generate 성공 시 곧바로 0으로 채워진다. 예전엔 selectedVariantIndex와
  // variantChosen을 따로 둬서 두 곳에서 손으로 맞춰야 했다(desync 위험) —
  // 단일 state로 합친다.
  const [chosenVariantIndex, setChosenVariantIndex] = useState<number | null>(
    null,
  );
  const variantChosen = chosenVariantIndex !== null;
  const selectedVariantIndex = chosenVariantIndex ?? 0;
  // AI가 추가 제안한 항목 중 저장 전에 지운 것들의 itemId. 새로 생성하면 비운다.
  const [dismissedAiItemIds, setDismissedAiItemIds] = useState<Set<string>>(
    new Set(),
  );
  // 혼잡 기반 순서변경 제안(suggestions) 중 사용자가 수락한 것들의 key
  // (suggestionKey). 새로 생성하면 비운다.
  const [acceptedSuggestionKeys, setAcceptedSuggestionKeys] = useState<
    Set<string>
  >(new Set());
  // 이번 생성 요청에 startContentId로 지정한 장소. 결과 화면에서 "출발"
  // 배지를 표시하는 데만 쓰고, 저장된 일정 재조회 경로에는 없다.
  const [requestedStartContentId, setRequestedStartContentId] = useState<
    string | undefined
  >(undefined);
  const {
    items,
    hydrated: basketHydrated,
    clear: clearBasket,
    save: saveBasket,
  } = useBasket();
  const { add: addSavedItinerary } = useSavedItineraries();
  const { runAuthed, status: authStatus } = useAuth();

  // 미리보기 단계의 일정으로 지도 데이터(좌표·경로)를 해석한다. 결과 화면에
  // 넘겨 지도를 그리고, 저장 시 그 시점 상태를 스냅샷으로 남긴다. 안을 아직
  // 고르지 않았으면(VariantSelector가 떠 있는 동안) 계산하지 않는다 — 안
  // 선택 전에 기본 0번 안 기준으로 카카오 지도 API를 미리 불렀다가, 사용자가
  // 다른 안을 고르면 그 요청이 그대로 낭비되는 문제가 있었다.
  const previewDays: Day[] =
    variantChosen &&
    (phase.status === "preview" ||
      phase.status === "saving" ||
      phase.status === "loginPreview")
      ? withAiItemsDismissed(
          applyAcceptedSuggestions(
            activeVariantOf(phase.data, selectedVariantIndex).days,
            phase.data.suggestions,
            acceptedSuggestionKeys,
          ),
          dismissedAiItemIds,
        )
      : EMPTY_DAYS;
  const mapData = useItineraryMapData(previewDays);
  const mapDataRef = useLatestMapDataRef(mapData);

  // generate 성공/AUTH_REQUIRED로 비운 바구니의 스냅샷. "로그인하고 일정 만들기"이나
  // 선택 화면(VariantSelector) 닫기로 흐름을 이어갈 때만 복원하고, 그냥
  // 페이지를 벗어나면 복원하지 않아 다른 화면에 담아둔 상태가 남지 않는다.
  const basketSnapshotRef = useRef<BasketItem[]>([]);
  const autoResumeTriggered = useRef(false);

  const parsedRegions = regions.split(",").filter(Boolean) as Region[];
  const parsedNights = Number(nights) || 0;
  const parsedCompanions = companions
    .split(",")
    .filter(Boolean) as CompanionCondition[];
  const loginNext = `/itinerary?${new URLSearchParams({ regions, startDate, nights, companions, resume: "1" }).toString()}`;

  // 생성 시퀀스(조건 동기화 → 바구니 반영 → generate)를 runAuthed로 감싸,
  // AUTH_REQUIRED가 나면 내부에서 토큰 재발급 후 1회 재시도한다.
  const generateMutation = useMutation({
    mutationFn: (options: ItineraryGenerateRequest | undefined) =>
      runAuthed(async (token) => {
        // generate는 서버에 저장된 바구니/조건을 읽어 생성하므로, 호출 전에
        // 현재 바구니/조건을 서버에 반영한다. options는 선택 값이라 undefined면
        // 기존과 완전히 같은 요청(자동차 단일안)이 된다.
        await updateBasketConditions(
          {
            region: parsedRegions[0],
            travelDate: startDate,
            duration: parsedNights,
            companions: parsedCompanions.map(
              (c) => COMPANION_CONDITION_TO_SERVER[c],
            ),
          },
          token,
        );

        // 로컬 바구니가 유일한 "진짜" 상태이고, 서버 바구니는 generate 직전에만
        // 로컬과 맞춰주는 일회용 스냅샷이다. addBasketItem만 반복 호출하면
        // 서버 쪽엔 과거 세션에서 추가된 항목이 지워지지 않고 영구히 쌓여서(서버는
        // 삭제 API를 따로 호출해야만 지워짐), 지금 로컬엔 없는 콘텐츠까지
        // generate에 딸려 들어가는 문제가 있었다(예: 예전에 담았다 뺀 콘텐츠가
        // 중복으로 재등장). 그래서 여기서 서버 바구니를 조회해 로컬과 diff를 떠서
        // 로컬에 없는 항목은 지우고, 서버에 없는 항목만 추가한다.
        const serverBasket = await getBasket(token);
        const localContentIds = new Set(items.map((item) => item.content.id));
        const serverContentIds = new Set(
          serverBasket.items.map((item) => item.contentId),
        );

        // 순차로 호출한다 — Promise.all로 병렬화하면 서버 바구니 순서가
        // 로컬 순서와 달라지고(스케줄러의 startContentId 기본값이 바구니
        // 순서를 읽을 수 있음), 중간 항목이 실패해도(BASKET_LIMIT_EXCEEDED
        // 등) 나머지는 이미 요청이 나가버려 부분 상태가 남는다.
        for (const serverItem of serverBasket.items) {
          if (localContentIds.has(serverItem.contentId)) continue;
          await removeBasketItem(serverItem.itemId, token);
        }

        for (const item of items) {
          if (serverContentIds.has(item.content.id)) continue;
          try {
            await addBasketItem(
              {
                contentId: item.content.id,
                priority:
                  BASKET_PRIORITY_TO_SERVER[item.priority ?? "OPTIONAL"],
                title: item.content.name,
                ...(item.content.imageUrl
                  ? { thumbnailUrl: item.content.imageUrl }
                  : {}),
                ...(item.desiredStayMinutes
                  ? { desiredStayMinutes: item.desiredStayMinutes }
                  : {}),
              },
              token,
            );
          } catch (err) {
            const parsed = parseApiError(err);
            if (parsed.code !== "BASKET_ITEM_DUPLICATE") throw err;
          }
        }

        return generateItinerary(options, token);
      }),
  });

  // 저장도 runAuthed로 감싼다. 재발급 후에도 AUTH_REQUIRED면 최종 실패로 취급한다.
  const saveMutation = useMutation({
    mutationFn: (request: SaveItineraryRequest) =>
      runAuthed((token) => saveItinerary(request, token)),
  });

  function handleGenerate(options?: ItineraryGenerateRequest) {
    if (phase.status === "loading") return;

    setPhase({ status: "loading" });
    setRequestedStartContentId(options?.startContentId);

    generateMutation.mutate(options, {
      // 이 시점 바구니 내용은 이미 서버 바구니로 반영돼 AI 생성에 쓰였으니
      // 로컬 바구니(장바구니)는 비운다 — 담아둔 콘텐츠가 생성 후에도 그대로
      // 남아있던 문제를 해결한다.
      onSuccess: (data) => {
        // 스냅샷을 먼저 남겨 안이 여러 개일 때 VariantSelector를 닫아도
        // (선택 없이 취소) 방금 비운 바구니를 되돌릴 수 있게 한다.
        basketSnapshotRef.current = items;
        clearBasket();
        setChosenVariantIndex(data.variants.length <= 1 ? 0 : null);
        setDismissedAiItemIds(new Set());
        setAcceptedSuggestionKeys(new Set());
        setPhase({ status: "preview", data });
      },
      onError: (err) => {
        const { message, code, traceId } = parseApiError(err);
        // runAuthed가 이미 재발급+재시도를 1회 했으므로, 여기 도달한 AUTH_REQUIRED는
        // 재발급까지 실패한 최종 상태다 → 로그인 안내 미리보기로 전환한다.
        if (code === "AUTH_REQUIRED") {
          const data = buildLoginPreviewItinerary(
            items,
            parsedRegions[0],
            startDate,
            parsedNights,
            options?.dayStartTimes,
          );
          // 아직 일정을 만든 것이 아니므로 바구니는 비우지 않는다. 어디서
          // 로그인하든, 화면을 벗어나든 담은 곳이 남아 있어야 이어 갈 수 있다.
          basketSnapshotRef.current = items;
          // 로그인 왕복은 전체 페이지 이동이라 이 컴포넌트의 state가 모두
          // 사라진다 — 이번 시도에 쓴 옵션(mode·startContentId 등)을
          // sessionStorage에 남겨 로그인 후 autoResume이 같은 조건으로
          // 재생성하게 한다. 저장이 막힌 환경(프라이빗 모드 등)이면 그냥
          // 기본 옵션으로 재생성된다.
          savePendingGenerateOptions(options ?? {});
          setChosenVariantIndex(data.variants.length <= 1 ? 0 : null);
          setDismissedAiItemIds(new Set());
          setAcceptedSuggestionKeys(new Set());
          setPhase({ status: "loginPreview", data });
          return;
        }
        setPhase({ status: "error", message, code, traceId });
      },
    });
  }

  // 로그인 후 이 화면으로 되돌아온 경우(autoResume) 바구니에 항목이 복원돼
  // 있으면 곧바로 진짜 생성을 다시 시도한다. 마운트 후 한 번만. PreGenerateView를
  // 거치지 않는 경로라, 로그인 전 시도에 쓴 옵션을 sessionStorage에서 되살려
  // 넘긴다 — 못 찾으면(직접 URL 진입 등) 그쪽과 같은 기본값(전체 이동수단)으로
  // 대체한다. 이걸 빼먹으면 서버가 CAR 단일 안으로 되돌아가 카드 선택 화면이
  // 뜨지 않거나, 로그인 전에 고른 구성 방식·시작 장소가 조용히 사라진다.
  // biome-ignore lint/correctness/useExhaustiveDependencies: handleGenerate는 매 렌더 재생성되지만 실행 시점 최신 상태를 클로저로 캡처한다
  useEffect(() => {
    if (!autoResume || autoResumeTriggered.current) return;
    if (phase.status !== "idle") return;
    // 바구니가 로드되기 전의 빈 배열을 "비어 있음"으로 오판하지 않는다.
    if (!basketHydrated) return;
    // 세션 확인 전이면 기다리고, 로그인하지 않고 돌아왔으면 시작하지 않는다.
    // 토큰 없이 보내면 거절되고, 누르지도 않은 예시 화면으로 넘어간다.
    if (authStatus !== "authenticated") return;
    // 다른 탭에서 비웠거나 주소로 바로 들어오면 비어 있을 수 있다 — 빈 바구니로
    // generate를 쏘지 않고, 남은 임시 옵션만 지운 채 기본 화면에 머문다.
    if (items.length < 2) {
      autoResumeTriggered.current = true;
      try {
        sessionStorage.removeItem(PENDING_GENERATE_OPTIONS_KEY);
      } catch {
        // 접근 실패는 무시한다.
      }
      return;
    }
    autoResumeTriggered.current = true;

    let options: ItineraryGenerateRequest = { travelModes: ALL_TRAVEL_MODES };
    try {
      const stored = sessionStorage.getItem(PENDING_GENERATE_OPTIONS_KEY);
      if (stored) options = JSON.parse(stored) as ItineraryGenerateRequest;
      sessionStorage.removeItem(PENDING_GENERATE_OPTIONS_KEY);
    } catch {
      // 접근/파싱 실패는 기본 옵션으로 대체한다.
    }
    handleGenerate(options);
  }, [autoResume, phase.status, items.length, basketHydrated, authStatus]);

  // 선택 화면(VariantSelector)에서 안을 하나 확정한다. 이후 결과 화면은
  // 이 안의 days/adjustments만 보여준다.
  function handleSelectVariant(index: number) {
    setChosenVariantIndex(index);
  }

  // VariantSelector를 닫고 조건을 다시 만지러 간다. generate 성공 시 이미
  // 비운 바구니를 되돌리지 않으면 PreGenerateView가 콘텐츠 0개로 뜨고
  // 생성 버튼이 막혀(2개 이상 필요) 다시 시도할 방법이 없다. useCallback으로
  // 만들기 전 화면으로 돌아간다. 생성에 성공하면 바구니가 비워지므로 되돌려 놓아야
  // 다시 만들 수 있다.
  // 참조를 고정해 VariantSelector의 Escape 키 리스너가 렌더마다 해제·재등록되지
  // 않게 한다(saveBasket은 zustand 액션이라 참조가 이미 안정적이다).
  const handleStartOver = useCallback(() => {
    saveBasket(basketSnapshotRef.current);
    setPhase({ status: "idle" });
  }, [saveBasket]);

  // AI 추천 배지를 눌러 저장 전에 그 항목만 지운다(일반 삭제와 달리 확인 단계 없음).
  function handleDismissAiSuggestion(_dayId: string, itemId: string) {
    setDismissedAiItemIds((prev) => new Set(prev).add(itemId));
  }

  // 혼잡 기반 순서변경 제안을 수락한다 — 서버는 재정렬하지 않으므로 여기서
  // 직접 순서를 바꾼다(applyAcceptedSuggestions). 저장 전 미리보기 단계라
  // PATCH를 호출하지 않고, 바뀐 순서가 그대로 저장 요청에 실린다.
  function handleAcceptSuggestion(suggestion: ItinerarySuggestion) {
    setAcceptedSuggestionKeys((prev) =>
      new Set(prev).add(suggestionKey(suggestion)),
    );
  }

  function handleSave(title: string) {
    if (phase.status !== "preview") return;
    const previewData = phase.data;
    // 저장 버튼은 안을 이미 확정한 뒤(variantChosen)에만 보이므로, 위에서
    // 계산한 previewDays가 곧 탭으로 고른 안에 수락한 순서변경을 반영하고
    // AI 추천을 지운 결과다.
    // 장소가 없는 날이 있으면 백엔드가 저장을 거부한다(저장 버튼도 이미 막혀 있음).
    if (hasEmptyDay(previewDays)) return;

    setPhase({ status: "saving", data: previewData });

    const request: SaveItineraryRequest = {
      title,
      region: previewData.region,
      travelDate: previewData.travelDate,
      duration: previewData.duration,
      days: toSaveDays(previewDays),
    };

    saveMutation.mutate(request, {
      onSuccess: (saved) => {
        addSavedItinerary({
          itineraryId: saved.itineraryId,
          title: saved.title,
          region: saved.region,
          travelDate: saved.travelDate,
          duration: saved.duration,
          savedAt: Date.now(),
        });
        // 저장 시점 지도 상태(좌표·경로)를 스냅샷으로 남긴다 — 저장한 일정을
        // 다시 볼 때 재조회 없이 지도를 그린다.
        syncMapSnapshot(saved, mapDataRef.current);
        setTitleDraft(null);
        setPhase({ status: "saved", data: saved });
      },
      onError: (err) => {
        const parsed = parseApiError(err);
        setPhase({ status: "preview", data: previewData, error: parsed });
      },
    });
  }

  if (phase.status === "saved") {
    return (
      <SavedItineraryPanel key={phase.data.itineraryId} data={phase.data} />
    );
  }

  // 안(variants)이 여러 개면 결과 화면 대신 먼저 카드로 비교해 고르게 한다.
  // 저장/로그인 전 미리보기 화면은 이 선택 뒤에야 등장한다.
  if (
    (phase.status === "preview" || phase.status === "loginPreview") &&
    !variantChosen &&
    phase.data.variants.length > 1
  ) {
    return (
      <VariantSelector
        variants={phase.data.variants}
        onSelect={handleSelectVariant}
        onClose={handleStartOver}
      />
    );
  }

  if (phase.status === "loginPreview") {
    // 로그인 전/후 결과 화면을 통일한다: 요약은 preview와 동일한
    // TripSummary, "예시" 안내는 시간표 위에 둔다. 위에서 계산한
    // previewDays가 곧 이 안(activeVariant)에 순서변경·AI 추천 지우기를
    // 반영한 결과다.
    const activeVariant = activeVariantOf(phase.data, selectedVariantIndex);
    const previewItemCount = previewDays.reduce(
      (sum, day) => sum + day.items.length,
      0,
    );
    return (
      <ItineraryResultLayout
        region={phase.data.region}
        duration={phase.data.duration}
        travelDate={phase.data.travelDate}
        days={previewDays}
        mapData={mapData}
        travelMode={activeVariant.travelMode}
        actionBar={
          <ActionBar>
            <Button
              variant="outline"
              onClick={() => setPhase({ status: "idle" })}
            >
              다시 만들기
            </Button>
            <Button asChild className="flex-1">
              <Link href={`/login?next=${encodeURIComponent(loginNext)}`}>
                로그인하고 일정 만들기
              </Link>
            </Button>
          </ActionBar>
        }
        banner={
          <>
            {/* 제안은 variants[0] 기준으로 계산되므로 그 안을 보고 있을 때만. */}
            {selectedVariantIndex === 0 && (
              <CongestionSuggestions
                suggestions={phase.data.suggestions}
                acceptedKeys={acceptedSuggestionKeys}
                onAccept={handleAcceptSuggestion}
              />
            )}
            <p className="rounded-lg bg-muted px-4 py-3 text-sm leading-5">
              담은 곳을 순서대로 놓은 예시예요. AI가 짠 일정은 로그인하면 만들
              수 있어요.
            </p>
          </>
        }
      >
        {(selectedDayIndex, onSelectDay) => (
          <ItineraryResult
            data={{
              days: previewDays,
              adjustments: activeVariant.adjustments,
            }}
            mapData={mapData}
            selectedDayIndex={selectedDayIndex}
            onSelectDay={onSelectDay}
            hideMap
            summary={
              <>
                <TripSummary
                  regions={parsedRegions}
                  startDate={startDate}
                  nights={parsedNights}
                  companions={parsedCompanions}
                  items={basketSnapshotRef.current}
                  showItemList={false}
                  itemCount={previewItemCount}
                  days={previewDays}
                  travelSummary={null}
                  departureTime={previewDays[0]?.items[0]?.startTime ?? null}
                  walkingMinutes={activeVariant.metrics.totalWalkingMinutes}
                />
                <TripDistanceCard
                  mapDays={mapData.days}
                  days={previewDays}
                  travelMode={activeVariant.travelMode}
                />
              </>
            }
            hideAdjustments
            onDismissAiSuggestion={handleDismissAiSuggestion}
            travelMode={activeVariant.travelMode}
            // buildLoginPreviewItinerary(로컬 목데이터)는 startContentId를
            // 반영하지 않고 순번대로 날짜를 배분하므로, 여기서 배지를 붙이면
            // 엉뚱한 장소가 "출발"로 표시될 수 있다 — 이 경로에서는 생략한다.
          />
        )}
      </ItineraryResultLayout>
    );
  }

  if (phase.status === "preview" || phase.status === "saving") {
    const isSaving = phase.status === "saving";
    // 위에서 계산한 previewDays가 곧 이 안(activeVariant)에 순서변경·AI
    // 추천 지우기를 반영한 결과다.
    const activeVariant = activeVariantOf(phase.data, selectedVariantIndex);
    const blockedByEmptyDay = hasEmptyDay(previewDays);
    const travelSummary = sumDayTravel(previewDays);
    // "이동 거리 합계" 줄이 있으면 요약의 "총 이동 거리"는 뺀다. 같은 표에 산출
    // 기준이 다른 거리가 두 번 나오면 어느 쪽이 맞는지 알 수 없다.
    const hasDistanceTotal =
      tripDistance({
        mapDays: mapData.days,
        days: previewDays,
        travelMode: activeVariant.travelMode,
      }) !== null;
    return (
      <ItineraryResultLayout
        region={phase.data.region}
        duration={phase.data.duration}
        travelDate={phase.data.travelDate}
        days={previewDays}
        mapData={mapData}
        travelMode={activeVariant.travelMode}
        toolbar={<HomeLink />}
        actionBar={
          <ActionBar
            notice={
              <>
                {phase.status === "preview" && phase.error && (
                  <p role="alert" className="text-sm text-destructive">
                    {phase.error.message}
                    {phase.error.traceId && ` (참고: ${phase.error.traceId})`}
                  </p>
                )}
                {blockedByEmptyDay && (
                  <p className="text-sm text-muted-foreground">
                    장소가 없는 날이 있어 저장할 수 없어요. 기간을 줄이거나 다시
                    만들어 주세요.
                  </p>
                )}
              </>
            }
          >
            {titleDraft === null ? (
              <>
                <Button
                  variant="outline"
                  disabled={isSaving}
                  onClick={handleStartOver}
                >
                  다시 만들기
                </Button>
                <Button
                  className="flex-1"
                  disabled={isSaving || blockedByEmptyDay}
                  onClick={() => setTitleDraft(activeVariant.title)}
                >
                  저장
                </Button>
              </>
            ) : (
              <form
                className="flex w-full flex-wrap gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  const trimmed = titleDraft.trim();
                  if (!trimmed) return;
                  handleSave(trimmed);
                }}
              >
                <div className="flex w-full flex-col gap-1.5">
                  <label
                    htmlFor="itinerary-title"
                    className="text-[13px] leading-5 font-medium"
                  >
                    일정명
                  </label>
                  <input
                    id="itinerary-title"
                    className={cn(
                      "h-11 w-full rounded-md border border-input bg-background px-3 text-base shadow-xs disabled:opacity-50 md:text-sm",
                      FOCUS_CLASS,
                    )}
                    value={titleDraft}
                    disabled={isSaving}
                    onChange={(e) => setTitleDraft(e.target.value)}
                  />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  disabled={isSaving}
                  onClick={() => setTitleDraft(null)}
                >
                  취소
                </Button>
                <Button
                  type="submit"
                  className="flex-1"
                  disabled={isSaving || titleDraft.trim() === ""}
                >
                  {isSaving ? "저장 중..." : "저장하기"}
                </Button>
              </form>
            )}
          </ActionBar>
        }
        banner={
          <>
            {/* 제안은 variants[0] 기준으로 계산되므로 그 안을 보고 있을 때만. */}
            {selectedVariantIndex === 0 && (
              <CongestionSuggestions
                suggestions={phase.data.suggestions}
                acceptedKeys={acceptedSuggestionKeys}
                onAccept={handleAcceptSuggestion}
              />
            )}
            <UnplacedNotice unplaced={activeVariant.unplaced ?? []} />
            <AdjustmentsNotice adjustments={activeVariant.adjustments} />
          </>
        }
      >
        {(selectedDayIndex, onSelectDay) => (
          <ItineraryResult
            data={{
              days: previewDays,
              adjustments: activeVariant.adjustments,
            }}
            mapData={mapData}
            selectedDayIndex={selectedDayIndex}
            onSelectDay={onSelectDay}
            hideMap
            summary={
              <>
                <TripSummary
                  regions={parsedRegions}
                  startDate={startDate}
                  nights={parsedNights}
                  companions={parsedCompanions}
                  items={items}
                  showItemList={false}
                  // 생성 성공 시 로컬 바구니를 비우므로(handleGenerate), 결과 화면의
                  // "담은 콘텐츠" 수는 실제 일정에 배치된 장소 수로 표시한다.
                  itemCount={previewDays.reduce(
                    (sum, day) => sum + day.items.length,
                    0,
                  )}
                  days={previewDays}
                  travelSummary={{
                    ...travelSummary,
                    totalKm: hasDistanceTotal ? null : travelSummary.totalKm,
                  }}
                  departureTime={previewDays[0]?.items[0]?.startTime ?? null}
                  walkingMinutes={activeVariant.metrics.totalWalkingMinutes}
                />
                <TripDistanceCard
                  mapDays={mapData.days}
                  days={previewDays}
                  travelMode={activeVariant.travelMode}
                />
              </>
            }
            hideAdjustments
            travelMode={activeVariant.travelMode}
            onDismissAiSuggestion={handleDismissAiSuggestion}
            startContentId={requestedStartContentId}
          />
        )}
      </ItineraryResultLayout>
    );
  }

  if (phase.status === "loading") {
    return <GeneratingState />;
  }

  // 생성 전(idle) · 생성 실패(error) 화면. 오류는 재시도 버튼과 함께
  // PreGenerateView 위쪽에 노출한다.
  return (
    <PreGenerateView
      regions={regions}
      startDate={startDate}
      nights={nights}
      companions={companions}
      onGenerate={handleGenerate}
      error={
        phase.status === "error"
          ? { message: phase.message, traceId: phase.traceId }
          : null
      }
    />
  );
}
