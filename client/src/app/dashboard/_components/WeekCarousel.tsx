"use client";

import { ArrowLeft01Icon, ArrowRight01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import Link from "next/link";
import {
  type FocusEvent,
  type PointerEvent,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { ContentImage } from "@/components/ContentImage";
import {
  CARD_CLASS,
  FOCUS_CLASS,
  SMALL_BUTTON_CLASS,
} from "@/components/surfaceStyles";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { cn } from "@/lib/utils";
import { CATEGORY_LABELS, type Content } from "@/types/content";
import { REGION_LABELS } from "@/types/region";
import { WEEK_HEAD_CLASS } from "./HomeLayout";
import styles from "./home.module.css";

const INTERVAL_MS = 5_000;
// 이만큼 옆으로 밀어야 넘긴다. 사진을 누르다 손가락이 조금 움직인 것과 가른다.
const SWIPE_PX = 40;

const ARROW_CLASS = cn(SMALL_BUTTON_CLASS, "w-8 px-0");

function subscribeVisibility(onChange: () => void) {
  document.addEventListener("visibilitychange", onChange);
  return () => document.removeEventListener("visibilitychange", onChange);
}

const isPageVisible = () => document.visibilityState !== "hidden";

function describe({ region, category }: Content): string {
  return [REGION_LABELS[region], category && CATEGORY_LABELS[category]]
    .filter(Boolean)
    .join(" ");
}

// 상세에 다녀와도 보던 곳에서 이어지게 화면 밖에 둔다. 새로고침하면 처음부터다.
let lastSeen: { id: string | null; isManual: boolean } = {
  id: null,
  isManual: false,
};

export function resetLastSeen() {
  lastSeen = { id: null, isManual: false };
}

interface WeekCarouselProps {
  // 한 곳 이상이어야 한다.
  picks: Content[];
}

export function WeekCarousel({ picks }: WeekCarouselProps) {
  const count = picks.length;
  const [index, setIndex] = useState(() =>
    // 그사이 추천이 바뀌어 없는 곳이면 처음부터 보인다.
    Math.max(
      0,
      picks.findIndex(({ id }) => id === lastSeen.id),
    ),
  );
  // 화면을 다시 받아 추천 수가 줄었을 수 있다.
  const current = Math.min(index, count - 1);
  const pick = picks[current];
  const region = REGION_LABELS[pick.region];

  // 손으로 한 번 넘기면 더는 저절로 넘어가지 않는다.
  const [isManual, setIsManual] = useState(() => lastSeen.isManual);
  const [isHovered, setIsHovered] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const isVisible = useSyncExternalStore(
    subscribeVisibility,
    isPageVisible,
    () => true,
  );
  const isReduced = useMediaQuery("(prefers-reduced-motion: reduce)");
  const isPlaying =
    count > 1 &&
    isVisible &&
    !(isManual || isHovered || isFocused || isReduced);

  // 보고 있는 사진의 앞뒤까지만 미리 받는다. 한 번 받은 것은 그대로 둔다.
  const [loadedIds, setLoadedIds] = useState<string[]>([]);
  const nearIds = [current, current + 1, current - 1 + count].map(
    (i) => picks[i % count].id,
  );
  if (nearIds.some((id) => !loadedIds.includes(id))) {
    setLoadedIds([...new Set([...loadedIds, ...nearIds])]);
  }

  useEffect(() => {
    if (!isPlaying) return;
    const timer = setTimeout(
      () => setIndex((current + 1) % count),
      INTERVAL_MS,
    );
    return () => clearTimeout(timer);
  }, [isPlaying, current, count]);

  useEffect(() => {
    lastSeen = { id: pick.id, isManual };
  }, [pick.id, isManual]);

  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const hasSwipedRef = useRef(false);

  function handlePick(next: number) {
    setIsManual(true);
    setIndex(next);
  }

  function handleMove(step: 1 | -1) {
    handlePick((current + step + count) % count);
  }

  function handleBlur(event: FocusEvent) {
    if (!event.currentTarget.contains(event.relatedTarget)) setIsFocused(false);
  }

  // 마우스로 끌면 브라우저가 링크를 끌어 옮긴다. 마우스에는 화살표가 있다.
  function handlePointerDown(event: PointerEvent) {
    hasSwipedRef.current = false;
    swipeStartRef.current =
      event.pointerType === "mouse"
        ? null
        : { x: event.clientX, y: event.clientY };
  }

  function handlePointerUp(event: PointerEvent) {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start || count < 2) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dx) < SWIPE_PX || Math.abs(dx) < Math.abs(dy)) return;
    hasSwipedRef.current = true;
    handleMove(dx < 0 ? 1 : -1);
  }

  return (
    <section
      aria-label="이번 주 가볼 만한 곳"
      onPointerEnter={() => setIsHovered(true)}
      onPointerLeave={() => setIsHovered(false)}
      onFocus={() => setIsFocused(true)}
      onBlur={handleBlur}
      className={cn(CARD_CLASS, "@container flex h-full flex-col")}
    >
      <div className={WEEK_HEAD_CLASS}>
        <div
          aria-live={isPlaying ? "off" : "polite"}
          className="min-w-0 flex-1"
        >
          <h2 className="line-clamp-2 text-base leading-6 font-semibold @sm:line-clamp-1">
            {pick.name}
          </h2>
          <p className="text-sm leading-5 text-muted-foreground">
            이번 주 가볼 만한 곳 · {describe(pick)}
          </p>
        </div>
        {count > 1 && (
          <div className="flex gap-1.5">
            <button
              type="button"
              aria-label="이전 장소"
              onClick={() => handleMove(-1)}
              className={ARROW_CLASS}
            >
              <HugeiconsIcon icon={ArrowLeft01Icon} size={16} strokeWidth={2} />
            </button>
            <button
              type="button"
              aria-label="다음 장소"
              onClick={() => handleMove(1)}
              className={ARROW_CLASS}
            >
              <HugeiconsIcon
                icon={ArrowRight01Icon}
                size={16}
                strokeWidth={2}
              />
            </button>
          </div>
        )}
      </div>
      <Link
        href={`/contents/${pick.id}`}
        aria-label={`${pick.name} 상세 보기`}
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        onPointerCancel={() => {
          swipeStartRef.current = null;
        }}
        onClick={(event) => {
          // 펜은 밀고 뗀 뒤에도 누른 것으로 본다. 키보드로 연 것(detail 0)은 막지 않는다.
          if (hasSwipedRef.current && event.detail > 0) event.preventDefault();
          hasSwipedRef.current = false;
        }}
        className={cn(
          styles.photo,
          FOCUS_CLASS,
          "relative block min-h-0 flex-1 touch-pan-y touch-pinch-zoom overflow-hidden bg-muted focus-visible:-outline-offset-4",
        )}
      >
        {/* 칸은 처음부터 모두 둔다. 새로 들어온 칸은 떠오르지 않고 바로 보인다. */}
        {picks.map((content, i) => (
          <span
            key={content.id}
            data-active={i === current ? "" : undefined}
            className={styles.slide}
          >
            {loadedIds.includes(content.id) && (
              <ContentImage
                src={content.imageUrl}
                alt=""
                category={content.category}
                size="xl"
                sizes="(max-width: 1000px) 100vw, 600px"
              />
            )}
          </span>
        ))}
      </Link>
      {/* 휴대폰에서는 점마다 44px을 차지해 한 줄에 다 들어가지 않는다. */}
      <div className="flex flex-none flex-wrap items-center gap-x-3 px-3 py-2 max-[359px]:px-1.5 max-[479px]:flex-col max-[479px]:items-stretch">
        {count > 1 && (
          <ul
            aria-label="추천 장소"
            className="flex max-[479px]:justify-center"
          >
            {picks.map((content, i) => (
              <li key={content.id}>
                <button
                  type="button"
                  aria-label={`${content.name} 보기`}
                  aria-current={i === current || undefined}
                  onClick={() => handlePick(i)}
                  className={cn(
                    FOCUS_CLASS,
                    "group flex h-9 w-7 items-center justify-center rounded-md focus-visible:-outline-offset-2 max-md:size-11 pointer-coarse:size-11",
                  )}
                >
                  <span
                    className={cn(
                      "h-[7px] rounded-full transition-[width,background-color] duration-300 motion-reduce:transition-none",
                      i === current
                        ? "w-5 bg-primary"
                        : "w-[7px] bg-ring group-hover:bg-muted-foreground",
                    )}
                  />
                </button>
              </li>
            ))}
          </ul>
        )}
        <Link
          href={`/explore?region=${pick.region}`}
          className={cn(SMALL_BUTTON_CLASS, "ml-auto max-[479px]:ml-0")}
        >
          {region}에서 더 보기
        </Link>
      </div>
    </section>
  );
}
