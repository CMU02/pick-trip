"use client";

import Image from "next/image";
import Link from "next/link";
import { type CSSProperties, useState } from "react";

import { cn } from "@/lib/utils";

import {
  COVER_PAGE_SIZE,
  type CoverRegion,
  coverTitle,
  groupByArea,
} from "../_lib/coverRegions";
import { LandingCtas } from "./LandingCtas";
import styles from "./landing.module.css";

interface CoverProps {
  regions: CoverRegion[];
}

// 표지. 한 번에 세 지역을 크게 보여 주고, 지역이 더 많으면 아래에 고르는
// 목록이 생긴다.
export function Cover({ regions }: CoverProps) {
  const [page, setPage] = useState(0);
  const [firstLine, secondLine] = coverTitle(regions);
  const visible = regions.slice(
    page * COVER_PAGE_SIZE,
    (page + 1) * COVER_PAGE_SIZE,
  );

  return (
    <section aria-labelledby="landing-title" className={styles.bleed}>
      <div className="flex flex-col items-start gap-x-12 gap-y-6 pt-3 pb-7 md:pt-5 md:pb-9 lg:flex-row lg:items-end lg:justify-between">
        <h1
          id="landing-title"
          className="text-[31px] leading-[41px] font-extrabold tracking-[-0.025em] md:text-[42px] md:leading-[54px]"
        >
          {firstLine}
          <br />
          {secondLine}
        </h1>
        <LandingCtas className={styles.ctaIn} />
      </div>

      {/* key가 바뀌면 행이 새로 그려져 여는 움직임이 다시 나온다. */}
      <div key={page} className={styles.rows}>
        {visible.map((region) => (
          <Link
            key={region.id}
            href={region.href}
            aria-label={`${region.name} 둘러보기: ${region.highlights.join(", ")}`}
            className={styles.row}
          >
            <span
              className={styles.name}
              style={
                { "--count": Array.from(region.name).length } as CSSProperties
              }
            >
              <span>{region.name}</span>
            </span>
            <span className={styles.photo}>
              <Image
                src={region.imageUrl}
                alt={region.imageAlt}
                fill
                loading="eager"
                sizes="(max-width: 767px) 50vw, 660px"
                className="object-cover"
              />
            </span>
            <span
              className={cn(
                styles.caption,
                "flex flex-wrap gap-x-2.5 text-sm leading-6 md:block md:text-[15px]",
              )}
            >
              {region.highlights.map((highlight) => (
                <span key={highlight} className="md:block">
                  {highlight}
                </span>
              ))}
              <span
                className={cn(
                  styles.more,
                  "ml-auto font-semibold underline underline-offset-4 md:mt-2 md:block",
                )}
              >
                둘러보기
              </span>
            </span>
          </Link>
        ))}
      </div>

      {regions.length > COVER_PAGE_SIZE && (
        <div className="mt-8 flex flex-col gap-x-14 gap-y-3 md:flex-row md:flex-wrap">
          {groupByArea(regions).map((group) => (
            <fieldset
              key={group.area}
              className="flex flex-wrap items-baseline gap-x-5.5 gap-y-1"
            >
              <legend className="float-left mr-5.5 text-[15px] leading-11 text-muted-foreground">
                {group.area}
              </legend>
              {group.regions.map((region) => (
                <button
                  key={region.id}
                  type="button"
                  aria-pressed={region.page === page}
                  onClick={() => setPage(region.page)}
                  className="min-h-11 text-[17px] font-semibold text-muted-foreground decoration-primary decoration-3 underline-offset-8 transition-colors hover:text-primary aria-pressed:text-foreground aria-pressed:underline md:text-xl"
                >
                  {region.name}
                </button>
              ))}
            </fieldset>
          ))}
        </div>
      )}
    </section>
  );
}
