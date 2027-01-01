"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type MouseEvent, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { FOCUS_CLASS } from "@/components/surfaceStyles";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { useGenerateItinerary } from "@/hooks/useGenerateItinerary";
import { useItineraryConsent } from "@/hooks/useItineraryConsent";
import { useItineraryMapData } from "@/hooks/useItineraryMapData";
import { hasAiConsent } from "@/lib/aiConsent";
import { loginHref } from "@/lib/dami/plan";
import { clippedStays, withEmptyDays } from "@/lib/itineraryEdit";
import { activeVariantOf } from "@/lib/itineraryVariants";
import { savePendingGenerateOptions } from "@/lib/pendingGenerate";
import { cn } from "@/lib/utils";
import { requestAiConsent } from "@/stores/aiConsentStore";
import {
  type DraftPhase,
  type DraftRequest,
  draftDays,
  draftSuggestions,
  useItineraryDraftStore,
} from "@/stores/itineraryDraftStore";
import {
  dismissNotice,
  type Notice,
  showNotice,
  useNoticeStore,
} from "@/stores/noticeStore";
import type {
  Day,
  ItinerarySuggestion,
  ItineraryVariant,
} from "@/types/itinerary";

import {
  formatMetrics,
  formatTripTravel,
  hasAnyPlace,
  isEditedDay,
  NO_PLACES,
  TITLE_MAX,
} from "../_lib/itinerarySummary";
import { ActionBar } from "./ActionBar";
import { AdjustmentsNotice } from "./AdjustmentsNotice";
import { AiItineraryNotice } from "./AiItineraryNotice";
import { CongestionSuggestions } from "./CongestionSuggestions";
import { ItineraryColumn } from "./ItineraryColumn";
import { SaveError } from "./SaveError";
import { SaveFirstShareButton } from "./SaveFirstShareButton";
import { UnplacedNotice } from "./UnplacedNotice";

// 글쇠판이 올라오는 동안 화면 크기가 이어서 바뀐다. 마지막 변화 뒤 이만큼 기다린다.
const KEYBOARD_SETTLE_MS = 150;
// 주소창(약 56px)보다 크고 글쇠판보다 작은 높이.
const KEYBOARD_MIN_PX = 150;

interface DraftViewProps {
  phase: Extract<DraftPhase, { status: "preview" | "loginPreview" | "saving" }>;
  request: DraftRequest;
  // 다시 만들 수 없으면 까닭을 알리고 false를 준다.
  canRegenerate: () => boolean;
  onRegenerate: () => void;
}

function loginPathOf({
  region,
  startDate,
  nights,
  companions,
}: DraftRequest): string {
  const query = new URLSearchParams({
    regions: region,
    startDate,
    nights: String(nights),
    companions: companions.join(","),
    resume: "1",
  });
  return loginHref(`/itinerary?${query}`);
}

/** 정한 머무는 시간. 정하지 않은 곳은 서버가 정하므로 줄었는지 알 수 없다. */
const wantedStays = ({ items }: DraftRequest) =>
  Object.fromEntries(
    items.flatMap(({ content, desiredStayMinutes }) =>
      desiredStayMinutes === null ? [] : [[content.id, desiredStayMinutes]],
    ),
  );

/** 저장하기 전의 일정과, 로그인하지 않은 사람에게 보이는 예시. */
export function DraftView({
  phase,
  request,
  canRegenerate,
  onRegenerate,
}: DraftViewProps) {
  const router = useRouter();
  const draft = useItineraryDraftStore();
  const { status } = useAuth();
  const { save } = useGenerateItinerary();
  const askConsent = useItineraryConsent();
  const [isNaming, setIsNaming] = useState(false);
  const [isAsking, setIsAsking] = useState(false);
  const [reportedVariants, setReportedVariants] = useState<number[]>([]);
  const saveButtonRef = useRef<HTMLButtonElement>(null);
  const regenerateButtonRef = useRef<HTMLButtonElement>(null);
  const timetableRef = useRef<HTMLDivElement>(null);
  const shareNoticeRef = useRef<Notice | null>(null);

  // 떠난 뒤에는 알림의 저장을 눌러도 일정명 칸을 열 수 없다.
  useEffect(
    () => () => {
      const { notice } = useNoticeStore.getState();
      if (notice && notice === shareNoticeRef.current) dismissNotice();
    },
    [],
  );

  const { data } = phase;
  const { variants, region, travelDate, duration } = data;
  const isExample = phase.status === "loginPreview";
  const isSaving = phase.status === "saving";
  const variant = activeVariantOf(data, draft.variantIndex);

  const days = withEmptyDays(draftDays(draft), duration);
  const mapData = useItineraryMapData(days);
  const hasPlaces = hasAnyPlace(days);
  const isEdited = days.some((day) => isEditedDay(day, variant.days));
  const placedIds = new Set(
    days.flatMap((day) => day.items.map((item) => item.contentId)),
  );

  const metrics = isEdited ? "" : formatMetrics(variant.metrics);
  const travel =
    variants.length > 1 && metrics
      ? null
      : metrics || formatTripTravel(days, mapData.days, variant.travelMode);

  async function handleSave(title: string) {
    const saved = await save(title);
    // 이 화면에 있으면 ItineraryClient가 저장한 일정으로 옮긴다.
    if (!saved || window.location.pathname === "/itinerary") return;
    useItineraryDraftStore.getState().reset();
    showNotice("일정을 저장했어요", {
      label: "열기",
      onAction: () => router.push(`/itineraries/${saved.itineraryId}`),
    });
  }

  function handleShare() {
    if (!hasPlaces) {
      showNotice(NO_PLACES);
      return;
    }
    showNotice("공유하려면 먼저 일정을 저장해 주세요", {
      label: "저장",
      // 알림이 떠 있는 동안 모두 뺐을 수 있다.
      onAction: () =>
        setIsNaming(hasAnyPlace(draftDays(useItineraryDraftStore.getState()))),
    });
    shareNoticeRef.current = useNoticeStore.getState().notice;
  }

  function handleAccept(suggestion: ItinerarySuggestion) {
    flushSync(() => draft.acceptSuggestion(suggestion));
    // 누른 버튼이 제안과 함께 사라진다.
    timetableRef.current?.focus({ preventScroll: true });
  }

  function handleReject(suggestion: ItinerarySuggestion) {
    flushSync(() => draft.rejectSuggestion(suggestion));
    timetableRef.current?.focus({ preventScroll: true });
  }

  function handleCancelNaming() {
    flushSync(() => setIsNaming(false));
    saveButtonRef.current?.focus();
  }

  function handleRegenerate() {
    if (canRegenerate()) askConsent(() => setIsAsking(true));
  }

  // 로그인하고 돌아오면 바로 만들기 시작하므로 떠나기 전에 묻는다.
  function handleLogin(event: MouseEvent) {
    const keepOptions = () => savePendingGenerateOptions(request.options);
    if (hasAiConsent()) {
      keepOptions();
      return;
    }
    event.preventDefault();
    requestAiConsent("itinerary", () => {
      keepOptions();
      router.push(loginPathOf(request));
    });
  }

  const saveError = phase.status === "preview" ? phase.error : undefined;

  return (
    <>
      <ItineraryColumn
        trip={{
          region,
          travelDate,
          duration,
          companions: request.companions,
        }}
        days={days}
        timetableRef={timetableRef}
        mapData={mapData}
        owner="itinerary"
        selectedDay={draft.selectedDay}
        onSelectDay={draft.selectDay}
        onEdit={draft.edit}
        travelMode={variant.travelMode}
        travel={travel}
        // 고치면 서버가 준 합계가 맞지 않는다.
        walkingMinutes={isEdited ? null : variant.metrics.totalWalkingMinutes}
        // 예시는 담은 순서대로 놓았을 뿐이라 그곳에서 출발하지 않을 수 있다.
        startContentId={isExample ? undefined : request.options.startContentId}
        isLocked={isSaving}
        share={
          !isExample && (
            <SaveFirstShareButton isDisabled={isSaving} onClick={handleShare} />
          )
        }
        banner={
          <>
            {isExample && (
              <p className="text-sm leading-5 text-muted-foreground">
                담은 곳을 순서대로 놓은 예시예요.{" "}
                {status === "authenticated"
                  ? "일정 만들기를 누르면 AI가 다시 짜요."
                  : "AI가 짠 일정은 로그인하면 만들 수 있어요."}
              </p>
            )}
            {!isExample && (
              <AiItineraryNotice
                // 안마다 설명이 달라, 적던 신고가 다른 안으로 넘어가지 않게 한다.
                key={draft.variantIndex}
                days={days}
                adjustments={variant.adjustments}
                isReported={reportedVariants.includes(draft.variantIndex)}
                onReported={() =>
                  setReportedVariants((now) => [...now, draft.variantIndex])
                }
              />
            )}
            {variants.length > 1 && (
              <VariantButtons
                variants={variants}
                edited={draft.edited}
                selectedIndex={draft.variantIndex}
                isDisabled={isSaving}
                onSelect={draft.chooseVariant}
              />
            )}
            <CongestionSuggestions
              suggestions={draftSuggestions(draft).map((suggestion) =>
                // 문구에는 날이 없어, 다른 날을 보고 있으면 무엇이 바뀌는지 모른다.
                days.length > 1
                  ? {
                      ...suggestion,
                      message: `${suggestion.dayIndex}일차 · ${suggestion.message}`,
                    }
                  : suggestion,
              )}
              onAccept={handleAccept}
              onReject={handleReject}
            />
            <UnplacedNotice
              unplaced={(variant.unplaced ?? []).filter(
                ({ contentId }) => !placedIds.has(contentId),
              )}
            />
            <AdjustmentsNotice
              adjustments={variant.adjustments}
              clipped={clippedStays(variant.days, wantedStays(request))}
            />
          </>
        }
        actionBar={
          <ActionBar
            notice={
              <>
                {saveError && <SaveError error={saveError} />}
                {!isExample && !hasPlaces && (
                  <p className="text-sm text-muted-foreground">{NO_PLACES}</p>
                )}
              </>
            }
          >
            {isNaming ? (
              <TitleForm
                defaultTitle={variant.title}
                isSaving={isSaving}
                canSave={hasPlaces}
                onSave={(title) => void handleSave(title)}
                onCancel={handleCancelNaming}
              />
            ) : (
              <>
                <Button
                  ref={regenerateButtonRef}
                  type="button"
                  variant="outline"
                  disabled={isSaving}
                  onClick={handleRegenerate}
                >
                  다시 만들기
                </Button>
                {!isExample && (
                  <Button
                    ref={saveButtonRef}
                    type="button"
                    className="flex-1"
                    disabled={isSaving || !hasPlaces}
                    onClick={() => setIsNaming(true)}
                  >
                    {isSaving ? "저장 중..." : "저장하기"}
                  </Button>
                )}
                {/* 다른 탭에서 로그인하고 돌아왔으면 여기서 바로 만든다. */}
                {isExample && status === "authenticated" && (
                  <Button
                    type="button"
                    className="flex-1"
                    onClick={onRegenerate}
                  >
                    일정 만들기
                  </Button>
                )}
                {isExample && status !== "authenticated" && (
                  <Button asChild className="flex-1">
                    <Link href={loginPathOf(request)} onClick={handleLogin}>
                      로그인하고 일정 만들기
                    </Link>
                  </Button>
                )}
              </>
            )}
          </ActionBar>
        }
      />

      <AlertDialog open={isAsking} onOpenChange={setIsAsking}>
        <AlertDialogContent
          onCloseAutoFocus={(event) => {
            // 여는 버튼이 이 창 밖에 있어 radix가 돌아갈 곳을 모른다.
            event.preventDefault();
            regenerateButtonRef.current?.focus();
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>일정을 다시 만들까요?</AlertDialogTitle>
            <AlertDialogDescription>
              지금 일정과 바꾼 순서는 사라지고, 담은 곳과 같은 조건으로 새로
              만들어요.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>취소</AlertDialogCancel>
            <AlertDialogAction onClick={onRegenerate}>
              다시 만들기
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

interface VariantButtonsProps {
  variants: ItineraryVariant[];
  edited: Record<number, Day[]>;
  selectedIndex: number;
  isDisabled: boolean;
  onSelect: (index: number) => void;
}

function VariantButtons({
  variants,
  edited,
  selectedIndex,
  isDisabled,
  onSelect,
}: VariantButtonsProps) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: 이름만 붙이는 버튼 묶음이라 fieldset의 모양이 필요 없다
    <div
      role="group"
      aria-label="이동 수단별 일정안"
      className="grid gap-2 @md:grid-cols-2"
    >
      {variants.map(({ travelMode, label, days, metrics }, index) => {
        const isEdited = edited[index]?.some((day) => isEditedDay(day, days));
        // 고치면 서버가 준 합계가 맞지 않는다.
        const summary = isEdited
          ? "직접 고친 안이에요"
          : formatMetrics(metrics);
        return (
          <button
            key={travelMode}
            type="button"
            aria-pressed={index === selectedIndex}
            disabled={isDisabled}
            onClick={() => onSelect(index)}
            className={cn(
              "flex min-h-14 flex-col justify-center rounded-lg border border-input px-3.5 py-2.5 text-left transition-colors hover:bg-accent disabled:pointer-events-none disabled:opacity-50 aria-pressed:border-primary aria-pressed:shadow-[inset_0_0_0_1px_var(--primary)]",
              FOCUS_CLASS,
            )}
          >
            <span className="text-sm leading-5 font-medium">{label}</span>{" "}
            {summary && (
              <span className="text-[13px] leading-[18px] text-muted-foreground tabular-nums">
                {summary}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

interface TitleFormProps {
  defaultTitle: string | null;
  isSaving: boolean;
  canSave: boolean;
  onSave: (title: string) => void;
  onCancel: () => void;
}

function TitleForm({
  defaultTitle,
  isSaving,
  canSave,
  onSave,
  onCancel,
}: TitleFormProps) {
  // 고치기 전에는 고른 안의 이름을 따른다.
  const [edited, setEdited] = useState<string | null>(null);
  // AI가 이름을 비워 보내기도 한다.
  const title = edited ?? (defaultTitle ?? "").slice(0, TITLE_MAX);
  const inputRef = useRef<HTMLInputElement>(null);
  const trimmed = title.trim();
  const isReady = canSave && trimmed !== "";

  useEffect(() => inputRef.current?.focus(), []);

  // 주소창이 접힌 채 칸을 열면 안드로이드 Chrome은 주소창을 다시 펴면서 그만큼을 빼지 않아,
  // 칸이 글쇠판 뒤에 남는다. 글쇠판이 다 올라온 뒤 한 번 더 보이는 곳으로 옮긴다.
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    // 확대하면 높이만 줄어든다. 배율을 곱해 화면에서 실제로 차지하는 높이로 견준다.
    const measure = () => viewport.height * viewport.scale;
    let settled = measure();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const handleResize = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const shrunk = settled - measure();
        settled = measure();
        const input = inputRef.current;
        // 주소창이 접히고 펴지거나 글쇠판을 닫을 때는 보던 곳을 그대로 둔다.
        if (shrunk > KEYBOARD_MIN_PX && document.activeElement === input) {
          input?.scrollIntoView({ block: "nearest" });
        }
      }, KEYBOARD_SETTLE_MS);
    };
    viewport.addEventListener("resize", handleResize);
    return () => {
      clearTimeout(timer);
      viewport.removeEventListener("resize", handleResize);
    };
  }, []);

  return (
    <form
      className="flex w-full gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (isReady) onSave(trimmed);
      }}
    >
      <input
        ref={inputRef}
        aria-label="일정명"
        placeholder="일정명"
        value={title}
        maxLength={TITLE_MAX}
        disabled={isSaving}
        onChange={(event) => setEdited(event.target.value)}
        className={cn(
          "h-11 min-w-0 flex-1 rounded-md border border-input bg-background px-3 text-base shadow-xs disabled:opacity-50 md:text-sm",
          FOCUS_CLASS,
        )}
      />
      <Button
        type="button"
        variant="outline"
        disabled={isSaving}
        onClick={onCancel}
      >
        취소
      </Button>
      <Button type="submit" disabled={isSaving || !isReady}>
        {isSaving ? "저장 중..." : "저장하기"}
      </Button>
    </form>
  );
}
