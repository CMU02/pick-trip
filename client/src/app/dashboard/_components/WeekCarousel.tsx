"use client";

import { ArrowLeft01Icon, ArrowRight01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import Link from "next/link";
import { useState } from "react";

import { ContentImage } from "@/components/ContentImage";
import {
  CARD_CLASS,
  CARD_HEAD_CLASS,
  FOCUS_CLASS,
  SMALL_BUTTON_CLASS,
} from "@/components/surfaceStyles";
import { cn } from "@/lib/utils";
import { CATEGORY_LABELS, type Content } from "@/types/content";
import { REGION_LABELS } from "@/types/region";
import styles from "./home.module.css";

const ARROW_CLASS = cn(SMALL_BUTTON_CLASS, "w-8 px-0");

function withNeighbors(index: number, count: number): number[] {
  return [index, (index + 1) % count, (index - 1 + count) % count];
}

function describe({ region, category }: Content): string {
  return [REGION_LABELS[region], category && CATEGORY_LABELS[category]]
    .filter(Boolean)
    .join(" ");
}

interface WeekCarouselProps {
  // 한 곳 이상이어야 한다.
  picks: Content[];
}

export function WeekCarousel({ picks }: WeekCarouselProps) {
  const [index, setIndex] = useState(0);
  // 보고 있는 사진의 앞뒤까지만 미리 받는다. 한 번 받은 것은 그대로 둔다.
  const [prepared, setPrepared] = useState(() =>
    withNeighbors(0, picks.length),
  );
  const pick = picks[index];

  function handleMove(step: 1 | -1) {
    const next = (index + step + picks.length) % picks.length;
    setIndex(next);
    setPrepared((prev) => [...prev, ...withNeighbors(next, picks.length)]);
  }

  return (
    <section
      aria-label="이번 주 가볼 만한 곳"
      className={cn(CARD_CLASS, "@container flex h-full flex-col")}
    >
      {/* 좁은 폭에서는 두 줄 이름에 맞춰 둬, 이름 길이에 따라 사진 크기가 바뀌지 않는다. */}
      <div className={cn(CARD_HEAD_CLASS, "min-h-[124px] @sm:min-h-0")}>
        <div aria-live="polite" className="min-w-0 flex-1">
          <h2 className="line-clamp-2 text-base leading-6 font-semibold @sm:line-clamp-1">
            {pick.name}
          </h2>
          <p className="text-sm leading-5 text-muted-foreground">
            이번 주 가볼 만한 곳 · {describe(pick)}
          </p>
        </div>
        {picks.length > 1 && (
          <>
            <span className="text-[13px] whitespace-nowrap text-muted-foreground tabular-nums">
              {index + 1} / {picks.length}
            </span>
            <div className="flex gap-1.5">
              <button
                type="button"
                aria-label="이전 장소"
                onClick={() => handleMove(-1)}
                className={ARROW_CLASS}
              >
                <HugeiconsIcon
                  icon={ArrowLeft01Icon}
                  size={16}
                  strokeWidth={2}
                />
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
          </>
        )}
      </div>
      <div className="relative min-h-0 flex-1">
        <Link
          href={`/contents/${pick.id}`}
          aria-label={`${pick.name} 상세 보기`}
          className={cn(
            styles.photo,
            FOCUS_CLASS,
            "absolute inset-0 block overflow-hidden bg-muted focus-visible:-outline-offset-4",
          )}
        >
          {picks.map(
            (content, i) =>
              prepared.includes(i) && (
                <span
                  key={content.id}
                  data-active={i === index ? "" : undefined}
                  className={styles.slide}
                >
                  <ContentImage
                    src={content.imageUrl}
                    alt=""
                    category={content.category}
                    size="xl"
                    sizes="(max-width: 1000px) 100vw, 600px"
                  />
                </span>
              ),
          )}
        </Link>
        <Link
          href="/dashboard/for-you"
          className={cn(SMALL_BUTTON_CLASS, "absolute bottom-4 left-4 z-1")}
        >
          추천 더 보기
        </Link>
      </div>
    </section>
  );
}
