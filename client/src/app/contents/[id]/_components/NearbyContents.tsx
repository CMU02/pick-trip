"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";

import { ContentImage } from "@/components/ContentImage";
import { RetryNote } from "@/components/RetryNote";
import { FOCUS_CLASS, SMALL_BUTTON_CLASS } from "@/components/surfaceStyles";
import { useBasketToggle } from "@/hooks/useBasketToggle";
import { cn } from "@/lib/utils";
import { useMapStageStore } from "@/stores/mapStageStore";
import {
  CATEGORY_LABELS,
  type Content,
  type ContentDetail,
  type NearbyContent,
} from "@/types/content";

import { useNearbyContents } from "../_lib/useNearbyContents";
import { SECTION_CLASS, SECTION_TITLE_CLASS } from "./sectionStyles";

const HEADING_ID = "nearby-heading";

function formatDistance(km: number): string {
  return km < 1 ? `${Math.round(km * 1000)}m` : `${km.toFixed(1)}km`;
}

// 같은 자리에 있는 곳은 서버가 0km와 0분을 준다.
const isRightHere = (km: number) => Math.round(km * 1000) === 0;

// 도로 거리(ROAD)면 자동차 소요 시간과 도로 거리를 함께, 길찾기가 실패해
// 직선거리로 폴백한 경우(STRAIGHT)면 그 사실을 밝히며 거리를 보여준다. 0분이나 0m가
// 될 만큼 가까우면 그 값은 적지 않는다.
function formatNearbyMeta(content: NearbyContent): string {
  if (isRightHere(content.distanceKm)) return "바로 옆";
  if (
    content.distanceBasis === "ROAD" &&
    content.durationMinutes !== undefined
  ) {
    if (content.durationMinutes === 0)
      return formatDistance(content.distanceKm);
    return `차로 약 ${content.durationMinutes}분 · ${formatDistance(content.distanceKm)}`;
  }
  return `직선거리 약 ${formatDistance(content.distanceKm)}`;
}

// 거리 설명은 항목마다 다를 수 있는 distanceBasis에 맞춘다.
function describeBasis(contentName: string, contents: NearbyContent[]) {
  if (contents.every((c) => c.distanceBasis === "STRAIGHT")) {
    return `${contentName}에서 직선으로 잰 거리예요`;
  }
  if (contents.every((c) => c.distanceBasis === "ROAD")) {
    return `${contentName}에서 차로 가는 거리예요`;
  }
  return `${contentName}에서 잰 거리예요`;
}

// 거리처럼 근처 조회에만 있는 값은 바구니에 남기지 않는다.
function toBasketContent({
  distanceKm,
  durationMinutes,
  distanceBasis,
  contentTypeId,
  ...content
}: NearbyContent): Content {
  return content;
}

function NearbyRow({ content }: { content: NearbyContent }) {
  const { id } = content;
  const { inBasket, canAdd, isBlocked, toggle } = useBasketToggle(
    toBasketContent(content),
  );
  // 줄을 가리키면 핀이, 핀을 가리키거나 고르면 줄이 강조된다.
  const isHot = useMapStageStore((s) => s.hotId === id);
  const isSelected = useMapStageStore((s) => s.selectedId === id);
  const hover = useMapStageStore((s) => s.hover);

  return (
    <li
      data-pin-card={id}
      data-lit={isHot || isSelected || undefined}
      aria-current={isSelected || undefined}
      onPointerEnter={() => hover(id)}
      onPointerLeave={() => hover(null)}
      onFocus={() => hover(id)}
      onBlur={() => hover(null)}
      className="flex scroll-mt-20 items-center gap-2.5 rounded-xl border p-2 pr-3 transition-[border-color,box-shadow] duration-150 data-[lit]:border-primary data-[lit]:shadow-[0_0_0_1px_var(--primary)] motion-reduce:transition-none"
    >
      <Link
        href={`/contents/${id}`}
        className={cn(
          "group flex min-w-0 flex-1 items-center gap-3 rounded-lg",
          FOCUS_CLASS,
        )}
      >
        <span className="relative size-14 flex-none overflow-hidden rounded-lg bg-muted">
          <ContentImage
            src={content.imageUrl}
            alt=""
            category={content.category}
            size="sm"
            sizes="56px"
          />
        </span>
        <span className="min-w-0">
          <span className="block text-sm font-medium group-hover:underline">
            {content.name}
          </span>
          <span className="mt-0.5 block text-[13px] leading-[18px] text-muted-foreground">
            {content.category ? `${CATEGORY_LABELS[content.category]} · ` : ""}
            {formatNearbyMeta(content)}
          </span>
        </span>
      </Link>
      {(canAdd || inBasket) && (
        <button
          type="button"
          aria-pressed={inBasket}
          aria-disabled={isBlocked}
          aria-label={`${content.name} ${inBasket ? "담았어요" : "담기"}`}
          onClick={() => void toggle()}
          className={cn(
            SMALL_BUTTON_CLASS,
            "w-19 px-0 shadow-none aria-disabled:opacity-50",
            inBasket && "border-transparent bg-muted",
          )}
        >
          {inBasket ? "담았어요" : "담기"}
        </button>
      )}
    </li>
  );
}

/** 가까운 세 곳. 좌표가 없거나 가까운 곳이 없으면 묶음째 두지 않는다. */
export function NearbyContents({ content }: { content: ContentDetail }) {
  const { contents, status, retry } = useNearbyContents(content);
  const selectedId = useMapStageStore((s) => s.selectedId);
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    if (selectedId === null) return;
    listRef.current
      ?.querySelector(`[data-pin-card="${CSS.escape(selectedId)}"]`)
      ?.scrollIntoView?.({ block: "nearest" });
  }, [selectedId]);

  if (status === "ready" && contents.length === 0) return null;

  return (
    <section className={SECTION_CLASS}>
      <h2 id={HEADING_ID} tabIndex={-1} className={SECTION_TITLE_CLASS}>
        가까운 곳
      </h2>
      {status === "loading" && (
        <div className="mt-3">
          <p role="status" className="sr-only">
            가까운 곳을 찾고 있어요
          </p>
          <div aria-hidden="true" className="flex flex-col gap-2">
            {[1, 2, 3].map((key) => (
              <div
                key={key}
                className="h-18.5 rounded-xl bg-muted motion-safe:animate-pulse"
              />
            ))}
          </div>
        </div>
      )}
      {status === "error" && (
        <div className="mt-3">
          <RetryNote
            text="가까운 곳을 불러오지 못했어요"
            onRetry={retry}
            headingId={HEADING_ID}
            buttonClassName={SMALL_BUTTON_CLASS}
          />
        </div>
      )}
      {contents.length > 0 && (
        <>
          <p className="text-[13px] leading-5 text-muted-foreground">
            {describeBasis(content.name, contents)}
          </p>
          <ul ref={listRef} className="mt-3 flex flex-col gap-2">
            {contents.map((place) => (
              <NearbyRow key={place.id} content={place} />
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
