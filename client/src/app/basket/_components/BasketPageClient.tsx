"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { LinkPendingSpinner } from "@/components/LinkPending";
import { FOCUS_CLASS, SMALL_BUTTON_CLASS } from "@/components/surfaceStyles";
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
import { useBasket } from "@/hooks/useBasket";
import { useItineraryConsent } from "@/hooks/useItineraryConsent";
import { useMapFold } from "@/hooks/useMapFold";
import { useStayDefaults } from "@/hooks/useStayDefaults";
import { shownStay, stepStay, toggleStart } from "@/lib/basketEdit";
import {
  buildBasketTimeline,
  formatClockWithinDay,
} from "@/lib/basketTimeline";
import { planHref, planOptions } from "@/lib/dami/plan";
import { sameSnapshot } from "@/lib/dami/snapshot";
import { formatMinutes } from "@/lib/dami/surfaceRules";
import { dateToKey } from "@/lib/date";
import { timeToMinutes } from "@/lib/itinerary";
import { savePendingGenerateOptions } from "@/lib/pendingGenerate";
import { cn } from "@/lib/utils";
import { latestBasketItems, useBasketStore } from "@/stores/basketStore";
import { useDamiStore } from "@/stores/damiStore";
import { tripKeyOf, useDayStartStore } from "@/stores/dayStartStore";
import {
  keptDraftStatus,
  useItineraryDraftStore,
} from "@/stores/itineraryDraftStore";
import { useMapStageStore } from "@/stores/mapStageStore";
import { showNotice } from "@/stores/noticeStore";
import { BASKET_BUSY, BASKET_WAITING, type BasketItem } from "@/types/basket";
import type { Content } from "@/types/content";
import type { DamiStep, DamiTrip } from "@/types/dami";
import { ALL_TRAVEL_MODES, type TravelMode } from "@/types/itinerary";
import { REGION_LABELS, type Region } from "@/types/region";

import {
  BASKET_HEADING_ID,
  focusBasket,
  hasFocusInRow,
} from "../_lib/basketFocus";
import { buildBasketScene } from "../_lib/basketScene";
import {
  clearBasket,
  editBasket,
  removePlace,
  tellSwapped,
} from "../_lib/basketUndo";
import { readSavedPlan, withoutPastDate } from "../_lib/savedPlan";
import { swapForSimilar, useSimilarSearch } from "../_lib/similarPlace";
import { BasketRow } from "./BasketRow";
import { MixedRegions } from "./MixedRegions";
import { DEFAULT_START_TIME, StartCard } from "./StartCard";
import { TripConditions } from "./TripConditions";

const MIN_PLACES = 2;
const PADDING_CLASS = "px-4 @md:px-6";

const editItem = (id: string, patch: (item: BasketItem) => BasketItem) =>
  editBasket((items) =>
    items.map((item) => (item.content.id === id ? patch(item) : item)),
  );

/** 담이가 답을 찾거나 바꾸는 중이면 까닭을 알리고 false를 준다. */
function canChangeTrip(): boolean {
  const { hydrated, pending, awaitingReply } = useDamiStore.getState();
  if (hydrated && !pending) return true;
  showNotice(awaitingReply ? BASKET_WAITING : BASKET_BUSY);
  return false;
}

async function changeTrip(steps: DamiStep[]): Promise<boolean> {
  if (!canChangeTrip()) return false;
  return useDamiStore.getState().changeConditions(steps, { isQuiet: true });
}

const modesOf = (trip: DamiTrip): TravelMode[] =>
  trip.travelModes.length > 0 ? trip.travelModes : ["CAR"];

function toggleMode(trip: DamiTrip, mode: TravelMode) {
  if (!canChangeTrip()) return;
  const picked = modesOf(trip);
  const modes = ALL_TRAVEL_MODES.filter(
    (value) => picked.includes(value) !== (value === mode),
  );
  if (modes.length === 0) {
    showNotice("이동 수단은 하나 이상 골라야 해요");
    return;
  }
  void changeTrip([{ kind: "travelModes", modes }]);
}

async function keepOnly(region: Region) {
  if (!canChangeTrip()) return;
  const before = latestBasketItems();
  const isKept = await useDamiStore
    .getState()
    .prepareRegion(region, { isQuiet: true });
  if (!isKept) return;
  const left = new Set(latestBasketItems().map((item) => item.content.id));
  const count = before.filter((item) => !left.has(item.content.id)).length;
  showNotice(`${REGION_LABELS[region]}만 남기고 ${count}곳을 뺐어요`);
  // 누른 지역 버튼도 사라졌다. 확인 창이 닫히며 포커스를 놓은 뒤에 옮긴다.
  setTimeout(() => focusBasket());
}

const hasMixedRegions = (items: BasketItem[]) =>
  new Set(items.map((item) => item.content.region)).size > 1;

export function BasketPageClient() {
  const { hydrated } = useBasket();
  const isTripReady = useDamiStore((s) => s.hydrated);
  return hydrated && isTripReady ? <BasketScreen /> : <Placeholder />;
}

// 저장소를 읽기 전에 그리면 빈 안내가 잠깐 비친다.
function Placeholder() {
  return (
    <div className={cn(PADDING_CLASS, "flex flex-col gap-6 pt-6 pb-10")}>
      <h1 className="text-[26px] leading-9 font-semibold tracking-tight">
        여행 바구니
      </h1>
      <p role="status" className="sr-only">
        바구니를 불러오는 중이에요
      </p>
      <div
        aria-hidden="true"
        className="h-64 animate-pulse rounded-[10px] bg-muted motion-reduce:animate-none"
      />
    </div>
  );
}

function BasketScreen() {
  const router = useRouter();
  const { status: authStatus } = useAuth();
  const askConsent = useItineraryConsent();
  const timelineId = useId();
  const items = useBasketStore((s) => s.items);
  const basketTrip = useDamiStore((s) => s.basketTrip);
  const isBlocked = useDamiStore((s) => s.pending);
  const dayStart = useDayStartStore();
  const selectedId = useMapStageStore((s) => s.selectedId);
  const mapFold = useMapFold("basket");
  const {
    defaults,
    coords,
    categories,
    failedIds,
    isLoading: isLocating,
    retry: retryDefaults,
  } = useStayDefaults(items);
  const replacingId = useSimilarSearch((s) => s.placeId);

  const [today, setToday] = useState(() => dateToKey(new Date()));
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [isCalendarOpen, setIsCalendarOpen] = useState(false);
  const [isAskingDate, setIsAskingDate] = useState(false);
  const listRef = useRef<HTMLOListElement>(null);
  const calendarRef = useRef<HTMLElement>(null);
  const planButtonRef = useRef<HTMLButtonElement>(null);
  const isGoingToCalendar = useRef(false);

  useEffect(() => {
    useMapStageStore
      .getState()
      .setScene(buildBasketScene(items, coords, isLocating));
  }, [items, coords, isLocating]);

  // 장면이 바뀔 때마다 지우면 고른 핀이 풀리므로 떠날 때만 지운다.
  useEffect(() => () => useMapStageStore.getState().clearScene("basket"), []);

  // 다른 탭에서 바꾼 것은 알려지지 않는다. 옛 값을 보고 고르지 않게 맞춘다.
  useEffect(() => {
    const sync = () => {
      if (document.visibilityState === "hidden") return;
      const now = dateToKey(new Date());
      setToday(now);
      readSavedPlan(now);
    };
    sync();
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("storage", sync);
    return () => {
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  useEffect(() => {
    if (selectedId === null) return;
    listRef.current
      ?.querySelector(`[data-pin-card="${CSS.escape(selectedId)}"]`)
      ?.scrollIntoView?.({ block: "nearest" });
  }, [selectedId]);

  const trip = withoutPastDate(basketTrip, today);
  const isEmpty = items.length === 0;
  const isMixed = hasMixedRegions(items);
  const region = isMixed ? null : (items[0]?.content.region ?? trip.region);

  const tripKey = tripKeyOf(basketTrip);
  const laterTimes = dayStart.tripKey === tripKey ? dayStart.times : [];
  const nights = trip.tripDate?.nights ?? 0;
  const times = [
    trip.departTime,
    ...Array.from({ length: nights }, (_, index) => laterTimes[index] ?? null),
  ];

  const stays = items.map((item) =>
    shownStay(item, defaults.get(item.content.id)),
  );
  const timeline = buildBasketTimeline(
    timeToMinutes(trip.departTime ?? DEFAULT_START_TIME) ?? 0,
    items.map(({ content }, index) => ({
      id: content.id,
      stayMinutes: stays[index],
      coordinate: coords.get(content.id) ?? null,
    })),
  );
  const endTime = formatClockWithinDay(timeline.endMinutes);

  function staySourceOf({ content: { id }, desiredStayMinutes }: BasketItem) {
    if (desiredStayMinutes !== null) return "picked";
    if (defaults.has(id)) return "default";
    return failedIds.has(id) ? "failed" : "loading";
  }

  function setTime(day: number, time: string) {
    if (day === 1) {
      void changeTrip([{ kind: "departTime", time }]);
      return;
    }
    dayStart.set(tripKey, times.slice(1).with(day - 2, time));
  }

  // 화면을 열어 둔 채 날이 바뀌었을 수 있다.
  function refreshToday(): string {
    const now = dateToKey(new Date());
    setToday(now);
    return now;
  }

  async function changeConditions(steps: DamiStep[]): Promise<boolean> {
    const now = refreshToday();
    const isPast = steps.some(
      (step) => step.kind === "tripDate" && step.tripDate.startDate < now,
    );
    if (isPast) {
      showNotice("이미 지난 날이에요. 날짜를 다시 골라 주세요.");
      return false;
    }
    return changeTrip(steps);
  }

  async function replacePlace(place: Content) {
    let hadFocus = false;
    const result = await swapForSimilar(place, trip, () => {
      hadFocus = hasFocusInRow(place.id);
    });
    const { status } = result;
    if (status === "replaced") {
      flushSync(() => setExpandedId((id) => (id === place.id ? null : id)));
      // 기다리는 동안 다른 곳을 보고 있었으면 화면을 끌고 가지 않는다.
      if (hadFocus) focusBasket(result.next.id, { preventScroll: true });
      tellSwapped(result.old, result.next);
    }
    if (status === "none") showNotice("바꿀 만한 장소가 없어요");
    if (status === "error") showNotice("잠시 후 다시 시도해 주세요");
  }

  /**
   * 누구인지 확인하는 중이면 회원인지 몰라 동의를 묻지 못했을 수 있다. 일정 화면에서 묻고
   * 거절하면 보던 일정으로 돌아가야 하므로 비우지 않고 맡긴다. 새로 만들면 거기서 바뀐다.
   */
  function shouldKeepDraft() {
    if (authStatus !== "loading") return false;
    const { phase } = useItineraryDraftStore.getState();
    const kept = keptDraftStatus() ?? phase.status;
    return kept === "preview" || kept === "saving";
  }

  function makePlan() {
    const draft = useItineraryDraftStore.getState();
    if (draft.phase.status === "saving") {
      showNotice("일정을 저장하는 중이에요. 저장이 끝나면 만들 수 있어요.");
      return;
    }
    const now = refreshToday();
    const saved = readSavedPlan(now);
    const shown = { trip: withoutPastDate(basketTrip, now), basket: items };
    if (!sameSnapshot(saved, shown)) {
      showNotice(
        "다른 탭에서 바꾼 내용을 불러왔어요. 확인하고 다시 눌러 주세요.",
      );
      return;
    }
    const snapshot = {
      ...saved,
      // 바구니를 비우고 다른 지역을 담으면 여행 지역이 앞의 것으로 남을 수 있다.
      trip: { ...saved.trip, region: items[0].content.region },
    };
    const href = planHref(snapshot);
    if (!href) {
      setIsAskingDate(true);
      return;
    }
    askConsent(() => {
      savePendingGenerateOptions(planOptions(snapshot, times.slice(1)));
      if (!shouldKeepDraft()) draft.reset();
      router.push(href);
    });
  }

  const mustCount = items.filter((item) => item.priority === "MUST").length;
  const blockedReason = isMixed
    ? "어느 지역으로 갈지 먼저 골라 주세요"
    : items.length < MIN_PLACES
      ? "2곳 이상 담으면 일정을 만들 수 있어요"
      : null;

  return (
    <div className="flex flex-col">
      <div className={cn(PADDING_CLASS, "flex flex-col gap-7 pt-6 pb-8")}>
        <header className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h1
            id={BASKET_HEADING_ID}
            tabIndex={-1}
            className="mr-auto text-[26px] leading-9 font-semibold tracking-tight outline-none"
          >
            {region ? REGION_LABELS[region] : "여행"} 바구니
            {!isEmpty && (
              <>
                {" "}
                <span className="font-medium text-muted-foreground tabular-nums">
                  {items.length}곳
                </span>
              </>
            )}
          </h1>
          <div className="flex gap-1.5">
            {mapFold.isReady && (
              <button
                type="button"
                className={cn(SMALL_BUTTON_CLASS, "shadow-none")}
                onClick={mapFold.toggle}
              >
                {mapFold.isFolded ? "지도 보기" : "지도 접기"}
              </button>
            )}
            {!isEmpty && (
              <button
                type="button"
                className={cn(
                  FOCUS_CLASS,
                  "h-8 flex-none rounded-md px-2 text-[13px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground max-md:h-11 pointer-coarse:h-11",
                )}
                onClick={clearBasket}
              >
                전체 비우기
              </button>
            )}
          </div>
        </header>

        <UnsavedPlan />

        {isMixed && (
          <MixedRegions items={items} isBlocked={isBlocked} onPick={keepOnly} />
        )}

        <TripConditions
          trip={trip}
          today={today}
          isBlocked={isBlocked}
          isCalendarOpen={isCalendarOpen}
          calendarRef={calendarRef}
          onCalendarChange={(isOpen) => {
            if (isOpen && !canChangeTrip()) return;
            refreshToday();
            setIsCalendarOpen(isOpen);
          }}
          onChange={changeConditions}
        />

        {isEmpty ? (
          <section className="flex flex-col items-start gap-4 border-t pt-7">
            <div>
              <h2 className="text-base leading-6 font-semibold">
                바구니가 비어 있어요
              </h2>
              <p className="text-sm text-muted-foreground">
                가고 싶은 곳을 2곳 이상 담으면 일정으로 이어 드려요.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button asChild>
                <Link href="/chat">
                  담이에게 묻기
                  <LinkPendingSpinner />
                </Link>
              </Button>
              <Button asChild variant="outline">
                <Link href="/explore">
                  탐색에서 고르기
                  <LinkPendingSpinner />
                </Link>
              </Button>
            </div>
          </section>
        ) : (
          <>
            <div className="border-t pt-7">
              <StartCard
                tripDate={trip.tripDate}
                times={times}
                travelModes={modesOf(trip)}
                isBlocked={isBlocked}
                onTime={setTime}
                onToggleMode={(mode) => toggleMode(trip, mode)}
              />
            </div>

            <section className="flex flex-col gap-4 border-t pt-7">
              <div>
                <h2
                  id={timelineId}
                  className="text-base leading-6 font-semibold"
                >
                  예상 시간표
                </h2>
                <p className="text-[13px] leading-5 text-muted-foreground">
                  담은 순서대로 머무는 시간만 이어 본 시간이에요. 동선·식사·쉬는
                  시간은 AI가 다시 짜요.
                </p>
              </div>
              <ol ref={listRef} aria-labelledby={timelineId}>
                {items.map((item, index) => {
                  const { id } = item.content;
                  const content = {
                    ...item.content,
                    category: categories.get(id),
                  };
                  const { startMinutes, straightKmFromPrevious } =
                    timeline.stops[index];
                  return (
                    <BasketRow
                      key={id}
                      number={index + 1}
                      item={{ ...item, content }}
                      time={
                        startMinutes === null
                          ? null
                          : formatClockWithinDay(startMinutes)
                      }
                      kmFromPrevious={straightKmFromPrevious}
                      stayMinutes={stays[index]}
                      staySource={staySourceOf(item)}
                      isExpanded={expandedId === id}
                      replacing={
                        replacingId === null
                          ? null
                          : replacingId === id
                            ? "self"
                            : "other"
                      }
                      onToggle={() =>
                        setExpandedId(expandedId === id ? null : id)
                      }
                      onRemove={() => removePlace(id)}
                      onPriority={(priority) =>
                        editItem(id, (now) => ({ ...now, priority }))
                      }
                      onStayStep={(dir) =>
                        editItem(id, (now) => ({
                          ...now,
                          desiredStayMinutes: stepStay(
                            shownStay(now, defaults.get(id)),
                            dir,
                          ),
                        }))
                      }
                      onStayRetry={retryDefaults}
                      onReplace={() => void replacePlace(content)}
                      onToggleStart={() =>
                        editBasket((now) => toggleStart(now, id))
                      }
                    />
                  );
                })}
              </ol>
              <div className="border-t pt-4 text-sm">
                {endTime ? (
                  <p className="flex items-baseline justify-between gap-3 font-medium">
                    <span>모두 돌면 끝나는 시간</span>
                    <span className="tabular-nums">{endTime}</span>
                  </p>
                ) : (
                  <p className="font-medium">
                    머무는 시간만 더해도 하루를 넘겨요
                  </p>
                )}
                <p className="text-[13px] leading-5 text-muted-foreground">
                  머무는 시간 {formatMinutes(timeline.totalStayMinutes)} ·
                  이동·식사 시간은 빠져 있어요
                </p>
              </div>
              <Button asChild variant="outline" className="self-start">
                <Link href="/explore">
                  탐색에서 더 담기
                  <LinkPendingSpinner />
                </Link>
              </Button>
            </section>
          </>
        )}
      </div>

      {!isEmpty && (
        <div
          data-slot="action-bar"
          className={cn(
            PADDING_CLASS,
            "sticky bottom-(--tabbar-h) z-10 flex flex-col gap-1.5 border-t bg-background pt-3 pb-[max(12px,var(--bottom-inset))]",
          )}
        >
          {blockedReason && (
            <p className="text-[13px] leading-5 text-muted-foreground">
              {blockedReason}
            </p>
          )}
          <Button
            ref={planButtonRef}
            size="lg"
            className="w-full"
            disabled={blockedReason !== null}
            onClick={makePlan}
          >
            일정 만들기
            <span className="font-normal tabular-nums">
              {items.length}곳 · 꼭 가기 {mustCount}
            </span>
          </Button>
        </div>
      )}

      <AlertDialog open={isAskingDate} onOpenChange={setIsAskingDate}>
        <AlertDialogContent
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            const target = isGoingToCalendar.current
              ? calendarRef
              : planButtonRef;
            isGoingToCalendar.current = false;
            target.current?.focus();
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>날짜를 선택해 주세요</AlertDialogTitle>
            <AlertDialogDescription>
              언제 떠나는지 알려주시면 일정을 만들 수 있어요.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>닫기</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                isGoingToCalendar.current = true;
                setIsCalendarOpen(true);
              }}
            >
              날짜 선택하기
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function UnsavedPlan() {
  const status = useItineraryDraftStore((s) => s.phase.status);
  const isUnsaved =
    status === "preview" || status === "loginPreview" || status === "saving";
  if (!isUnsaved && status !== "loading") return null;

  return (
    <div className="flex items-center justify-between gap-3 border-y py-3">
      <p className="text-sm font-medium">
        {isUnsaved ? "저장하지 않은 일정이 있어요" : "일정을 만들고 있어요"}
      </p>
      <Link href="/itinerary" className={cn(SMALL_BUTTON_CLASS, "shadow-none")}>
        이어 보기
        <LinkPendingSpinner />
      </Link>
    </div>
  );
}
