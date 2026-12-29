"use client";

import { MapsIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  type RefObject,
  Suspense,
  useEffect,
  useEffectEvent,
  useId,
  useRef,
} from "react";
import { flushSync } from "react-dom";

import { RetryNote } from "@/components/RetryNote";
import { FOCUS_CLASS, SMALL_BUTTON_CLASS } from "@/components/surfaceStyles";
import { useBasket } from "@/hooks/useBasket";
import { useMapFold } from "@/hooks/useMapFold";
import { buildExploreScene } from "@/lib/exploreScene";
import { cn } from "@/lib/utils";
import { useMapStageStore } from "@/stores/mapStageStore";
import { REGION_LABELS } from "@/types/region";

import { EXPLORE_WIDTH_CLASS, ExploreFilters } from "./ExploreFilters";
import { ExploreEmpty, ExploreError } from "./ExploreStatus";
import { FestivalRow } from "./FestivalRow";
import {
  PLACE_CARD_GRID_CLASS,
  PlaceCard,
  PlaceCardSkeletons,
} from "./PlaceCard";
import {
  isFilterInUrl,
  UrlListener,
  useExploreFilter,
} from "./useExploreFilter";
import { type ExploreSeed, useExploreList } from "./useExploreList";

const PADDING_CLASS = "px-4 md:px-5";

// 끝에 닿기 전에 미리 받아 기다리지 않게 하는 거리. 휴대폰에서는 푸터가 화면만큼 길어,
// 맨 끝으로 건너뛰면 목록의 끝이 화면 위로 지나간다. 그만큼 위도 살핀다.
const NEAR_END_MARGIN = "1200px 0px 600px 0px";

/** ref가 화면 아래쪽에 가까우면 onNear를 부른다. step이 달라지면 다시 살핀다. */
function useNearEnd(
  ref: RefObject<HTMLElement | null>,
  { isActive, step }: { isActive: boolean; step: number },
  onNear: () => void,
) {
  const handleNear = useEffectEvent(onNear);
  // 관찰자는 들고 날 때만 알린다. 펼친 뒤에도 여전히 가까우면 새로 관찰해야 안다.
  // biome-ignore lint/correctness/useExhaustiveDependencies: step은 값을 읽지 않고 다시 살피는 계기로만 쓴다
  useEffect(() => {
    if (!isActive || !ref.current) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) handleNear();
      },
      { rootMargin: NEAR_END_MARGIN },
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [ref, isActive, step]);
}

/**
 * 위에 붙은 제목과 조건의 높이를 목록에 적어 둔다. 폭, 입력 방식, 글꼴 크기에 따라 줄 수가
 * 달라져 고정값으로는 카드가 그 밑에 가린다.
 */
function useBarHeight(
  barRef: RefObject<HTMLElement | null>,
  listRef: RefObject<HTMLElement | null>,
) {
  useEffect(() => {
    const bar = barRef.current;
    if (!bar) return;
    const observer = new ResizeObserver(() => {
      listRef.current?.style.setProperty(
        "--explore-bar-h",
        `${bar.offsetHeight}px`,
      );
    });
    observer.observe(bar);
    return () => observer.disconnect();
  }, [barRef, listRef]);
}

function scrollToCard(id: string) {
  const isStill = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  document
    .querySelector(`[data-pin-card="${CSS.escape(id)}"]`)
    ?.scrollIntoView?.({
      block: "nearest",
      behavior: isStill ? "auto" : "smooth",
    });
}

interface ExploreClientProps {
  /** 서버가 받지 못했으면 null이고, 브라우저가 처음부터 받는다. */
  seed: ExploreSeed | null;
  // "YYYY-MM-DD"
  startDate: string;
}

export function ExploreClient({ seed, startDate }: ExploreClientProps) {
  const {
    filter,
    isKeywordSettled,
    setRegion,
    setCategories,
    setKeyword,
    clearIds,
    clear,
    handleUrlChange,
  } = useExploreFilter();
  const list = useExploreList(filter, seed, startDate);
  const { places, found, shown, isFiltered, isFoundKnown, failedStep } = list;
  const { items } = useBasket();
  const mapFold = useMapFold("explore");
  const headingRef = useRef<HTMLHeadingElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLParagraphElement>(null);
  const listHeadingId = useId();
  const { region } = filter;

  // 글자를 치는 동안과, 주소에 맞춰 곧 바뀔 조건으로는 지도를 건드리지 않는다.
  useEffect(() => {
    if (!isKeywordSettled || !isFilterInUrl(filter)) return;
    useMapStageStore.getState().setScene(
      buildExploreScene({
        places,
        found,
        isFoundKnown,
        basketIds: new Set(items.map(({ content }) => content.id)),
        region: filter.region ?? "ALL",
        ids: filter.ids,
        keyword: filter.keyword.trim().toLowerCase(),
      }),
    );
  }, [isKeywordSettled, filter, places, found, isFoundKnown, items]);

  // 장면이 바뀔 때마다 지우면 고른 핀이 풀리므로 떠날 때만 지운다.
  useEffect(() => () => useMapStageStore.getState().clearScene("explore"), []);

  const handleSelect = useEffectEvent((id: string) => {
    flushSync(() => list.reveal(id));
    scrollToCard(id);
  });
  useEffect(
    () =>
      useMapStageStore.subscribe(({ selectedId }, before) => {
        if (selectedId !== null && selectedId !== before.selectedId) {
          handleSelect(selectedId);
        }
      }),
    [],
  );

  useBarHeight(barRef, bodyRef);
  useNearEnd(
    endRef,
    { isActive: list.canShowMore, step: shown.length },
    list.showMore,
  );

  // 제목과 조건이 위에 붙는 폭에서는 목록 한가운데서 조건을 바꿀 수 있다.
  function changeFilter(change: () => void) {
    if (window.matchMedia("(min-width: 1024px)").matches) {
      window.scrollTo(0, 0);
    }
    change();
  }

  // 누른 버튼이 사라지므로 초점을 제목으로 옮긴다.
  function leaveButton(change: () => void) {
    headingRef.current?.focus({ preventScroll: true });
    changeFilter(change);
  }

  const isFailed = failedStep === "first";
  const isEmpty = list.isComplete && places.length === 0;
  const hasUnseen = shown.length < places.length;

  let listTitle = "장소";
  if (isFiltered && !isFailed) {
    if (list.isComplete) {
      listTitle = isEmpty
        ? "조건에 맞는 곳이 없어요"
        : `${places.length}곳을 찾았어요`;
    } else if (failedStep === "more") {
      listTitle =
        places.length > 0
          ? `지금까지 ${places.length}곳을 찾았어요`
          : "아직 찾지 못했어요";
    } else {
      listTitle = "찾고 있어요";
    }
  }

  let endText = "";
  if (list.isLoading) endText = "장소를 불러오고 있어요";
  else if (list.isLoadingMore) {
    endText = isFiltered ? "더 있는지 찾고 있어요" : "더 불러오고 있어요";
  } else if (list.isComplete && !isEmpty && !hasUnseen) {
    endText = `${places.length}곳을 모두 봤어요`;
  }

  return (
    <>
      <Suspense fallback={null}>
        <UrlListener onChange={handleUrlChange} />
      </Suspense>
      <div
        ref={barRef}
        className="border-b border-border bg-background lg:sticky lg:top-(--header-h) lg:z-10"
      >
        <header
          className={cn(
            PADDING_CLASS,
            "flex min-h-[60px] items-center gap-3 border-b border-border py-2",
          )}
        >
          <h1
            ref={headingRef}
            tabIndex={-1}
            className="min-w-0 flex-1 text-lg font-semibold outline-none"
          >
            {region ? `${REGION_LABELS[region]}에서 가 볼 곳` : "가 볼 곳"}
          </h1>
          {mapFold.isReady && (
            <button
              type="button"
              onClick={mapFold.toggle}
              className={cn(SMALL_BUTTON_CLASS, "max-md:hidden")}
            >
              <HugeiconsIcon
                icon={MapsIcon}
                size={15}
                strokeWidth={2}
                aria-hidden="true"
              />
              {mapFold.isFolded ? "지도 펼치기" : "지도 접기"}
            </button>
          )}
        </header>
        <ExploreFilters
          region={region}
          categories={filter.categories}
          keyword={filter.keyword}
          hasIds={filter.ids.length > 0}
          onRegionChange={(next) => changeFilter(() => setRegion(next))}
          onCategoriesChange={(next) => changeFilter(() => setCategories(next))}
          onKeywordChange={(next) => changeFilter(() => setKeyword(next))}
          onClearIds={() => leaveButton(clearIds)}
        />
      </div>

      <div
        ref={bodyRef}
        className={cn(
          EXPLORE_WIDTH_CLASS,
          PADDING_CLASS,
          "flex flex-1 flex-col gap-6 pt-5 pb-5",
        )}
      >
        {region && !isFiltered && <FestivalRow key={region} region={region} />}

        <section aria-labelledby={listHeadingId} className="@container">
          <div
            className={cn(
              "mb-2.5 flex min-h-8 items-center justify-between gap-3",
              (isFailed || isEmpty) && "sr-only",
            )}
          >
            {/* 찾은 수가 바뀌면 낭독기가 읽는다. */}
            <h2
              id={listHeadingId}
              tabIndex={-1}
              aria-live="polite"
              className="text-base leading-6 font-semibold tabular-nums outline-none"
            >
              {listTitle}
            </h2>
            {isFiltered && !isFailed && !isEmpty && (
              <button
                type="button"
                onClick={() => leaveButton(clear)}
                className={cn(
                  FOCUS_CLASS,
                  "h-8 flex-none rounded-md px-1.5 text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground max-md:h-11 pointer-coarse:h-11",
                )}
              >
                조건 지우기
              </button>
            )}
          </div>

          {isFailed && (
            <ExploreError
              onRetry={() => {
                headingRef.current?.focus({ preventScroll: true });
                list.retry();
              }}
            />
          )}
          {isEmpty && (
            <ExploreEmpty
              isFiltered={isFiltered}
              onClear={() => leaveButton(clear)}
            />
          )}
          {!isFailed && !isEmpty && (
            <ul className={PLACE_CARD_GRID_CLASS}>
              {shown.map((content) => (
                <li key={content.id}>
                  <PlaceCard content={content} hasRegion={region === null} />
                </li>
              ))}
              {list.isLoading && <PlaceCardSkeletons count={6} />}
              {list.isLoadingMore && !hasUnseen && (
                <PlaceCardSkeletons count={4} />
              )}
            </ul>
          )}

          {failedStep === "more" && (
            <div className="mt-4">
              <RetryNote
                text="더 불러오지 못했어요"
                onRetry={list.retry}
                isBusy={list.isLoadingMore}
                headingId={listHeadingId}
                buttonClassName={SMALL_BUTTON_CLASS}
              />
            </div>
          )}
          {/* 내용이 바뀔 때 낭독기가 읽도록 자리는 늘 둔다. 여기가 가까워지면 더 받는다. */}
          <p
            ref={endRef}
            role="status"
            className="min-h-px text-center text-sm text-muted-foreground tabular-nums not-empty:pt-6 not-empty:pb-2"
          >
            {endText}
          </p>
        </section>

        {mapFold.isReady && places.length > 0 && (
          // 푸터를 가리지 않게 목록 안에서만 화면 아래에 붙는다.
          <button
            type="button"
            data-slot="map-fab"
            onClick={mapFold.toggle}
            className={cn(
              FOCUS_CLASS,
              "sticky bottom-[calc(var(--tabbar-h)+var(--bottom-inset)+16px)] z-10 mt-auto flex h-[46px] items-center gap-2 self-center rounded-full bg-foreground px-5 text-sm font-semibold text-background shadow-lg md:hidden",
            )}
          >
            <HugeiconsIcon
              icon={MapsIcon}
              size={16}
              strokeWidth={2}
              aria-hidden="true"
            />
            지도 보기
          </button>
        )}
      </div>
    </>
  );
}
