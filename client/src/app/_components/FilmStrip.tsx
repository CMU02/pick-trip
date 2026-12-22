"use client";

import Link from "next/link";
import { type CSSProperties, useRef } from "react";

import { ContentImage } from "@/components/ContentImage";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import { CATEGORY_LABELS, type Content } from "@/types/content";

import { townOf } from "../_lib/weekPicks";
import styles from "./landing.module.css";
import { Reveal } from "./Reveal";

// 사진 크기를 일부러 다르게 둔다. 순서대로 돌려 쓴다.
const PHOTO_SIZES = [
  { w: 600, h: 430 },
  { w: 430, h: 300 },
  { w: 320, h: 410 },
  { w: 560, h: 360 },
  { w: 400, h: 280 },
] as const;

const ARROW_CLASS =
  "flex size-12 items-center justify-center rounded-lg border border-border bg-white transition-colors hover:bg-muted";

interface FilmStripProps {
  regionName: string;
  contents: Content[];
}

function describe(content: Content): string {
  return [
    content.category ? CATEGORY_LABELS[content.category] : null,
    townOf(content.address),
  ]
    .filter(Boolean)
    .join(", ");
}

export function FilmStrip({ regionName, contents }: FilmStripProps) {
  const stripRef = useRef<HTMLUListElement>(null);

  function handleMove(direction: 1 | -1) {
    const strip = stripRef.current;
    if (!strip) return;
    const isReduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    strip.scrollBy({
      left: direction * Math.min(640, strip.clientWidth * 0.8),
      behavior: isReduced ? "auto" : "smooth",
    });
  }

  return (
    <section aria-labelledby="film-title" className="pt-18 md:pt-32">
      <div className={cn(styles.bleed, "flex items-end justify-between gap-6")}>
        <Reveal>
          <h2
            id="film-title"
            className="text-[32px] leading-[42px] font-extrabold tracking-[-0.025em] md:text-[52px] md:leading-[64px]"
          >
            이번 주엔
            <br />
            {regionName}부터 가 볼까요
          </h2>
        </Reveal>
        <div className="flex gap-2 max-md:hidden">
          <button
            type="button"
            aria-label="이전 사진"
            onClick={() => handleMove(-1)}
            className={ARROW_CLASS}
          >
            <Icon name="chevron-left" size={24} />
          </button>
          <button
            type="button"
            aria-label="다음 사진"
            onClick={() => handleMove(1)}
            className={ARROW_CLASS}
          >
            <Icon name="chevron-right" size={24} />
          </button>
        </div>
      </div>
      <Reveal delayMs={120}>
        <ul ref={stripRef} className={cn(styles.strip, "mt-6 mb-3 md:mt-9")}>
          {contents.map((content, i) => {
            const size = PHOTO_SIZES[i % PHOTO_SIZES.length];
            return (
              <li key={content.id} className="flex-none">
                <Link
                  href={`/contents/${content.id}`}
                  className={styles.pick}
                  style={{ "--w": size.w, "--h": size.h } as CSSProperties}
                >
                  <span className={styles.pickPhoto}>
                    <ContentImage
                      src={content.imageUrl}
                      alt=""
                      category={content.category}
                      size="lg"
                      sizes={`${size.w}px`}
                    />
                  </span>
                  <strong className="mt-3 block text-[17px] leading-6 font-semibold transition-colors">
                    {content.name}
                  </strong>
                  <span className="block text-[15px] leading-6 text-muted-foreground">
                    {describe(content)}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </Reveal>
      <p className={cn(styles.bleed, "text-[13px] text-muted-foreground")}>
        사진 한국관광공사
      </p>
    </section>
  );
}
