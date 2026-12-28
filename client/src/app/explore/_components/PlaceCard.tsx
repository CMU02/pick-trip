"use client";

import Link from "next/link";

import { ContentImage } from "@/components/ContentImage";
import { CARD_CLASS, SMALL_BUTTON_CLASS } from "@/components/surfaceStyles";
import { useBasketToggle } from "@/hooks/useBasketToggle";
import { cn } from "@/lib/utils";
import { townOf } from "@/lib/weekPicks";
import { useMapStageStore } from "@/stores/mapStageStore";
import { CATEGORY_LABELS, type Content } from "@/types/content";
import { REGION_LABELS } from "@/types/region";

/** 카드가 놓이는 격자. @container 안에서 폭에 따라 2~4열이 된다. */
export const PLACE_CARD_GRID_CLASS =
  "grid grid-cols-2 gap-3 md:gap-4 @min-[600px]:grid-cols-3 @min-[900px]:grid-cols-4";

const PHOTO_CLASS = "relative aspect-[19/10] overflow-hidden bg-muted";
const BODY_CLASS = "px-3 pt-3 md:px-3.5";
const ACTION_CLASS = "px-3 pt-3 pb-3 md:px-3.5 md:pb-3.5";

// 화면 위에 붙는 제목과 조건(1024px 이상)에 가리지 않게 비켜 멈출 거리. 그 높이는
// ExploreClient가 재서 적는다.
const SCROLL_CLASS =
  "scroll-mt-4 lg:scroll-mt-[calc(var(--explore-bar-h,240px)+16px)]";

// "문화 · 화개면 · 실내". 지역이 섞이면 "문화 · 하동 화개면 · 실내".
function describe(
  { address, category, indoor, region }: Content,
  hasRegion: boolean,
): string {
  const town = townOf(address);
  const place =
    hasRegion || !town ? `${REGION_LABELS[region]} ${town}`.trim() : town;
  return [category && CATEGORY_LABELS[category], place, indoor && "실내"]
    .filter(Boolean)
    .join(" · ");
}

interface PlaceCardProps {
  content: Content;
  /** 여러 지역이 섞인 목록이면 켠다. */
  hasRegion: boolean;
}

// 카드 어디를 눌러도 상세가 열린다(after:inset-0). 담기는 그 위에 띄운다. 지도의 핀과
// 서로 강조한다.
export function PlaceCard({ content, hasRegion }: PlaceCardProps) {
  const { id, name } = content;
  const { inBasket, canAdd, isBlocked, toggle } = useBasketToggle(content);
  const isLit = useMapStageStore((s) => s.hotId === id || s.selectedId === id);
  const hover = useMapStageStore((s) => s.hover);
  const actionLabel = inBasket ? "담았어요" : "담기";

  return (
    <article
      data-pin-card={id}
      data-lit={isLit || undefined}
      onPointerEnter={() => hover(id)}
      onPointerLeave={() => hover(null)}
      onFocus={() => hover(id)}
      onBlur={() => hover(null)}
      className={cn(
        CARD_CLASS,
        SCROLL_CLASS,
        "group relative flex h-full flex-col transition-[border-color,box-shadow] has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-foreground data-lit:border-primary data-lit:shadow-[0_0_0_1px_var(--primary)] motion-reduce:transition-none",
      )}
    >
      <Link
        href={`/contents/${encodeURIComponent(id)}`}
        className={cn(
          SCROLL_CLASS,
          "block outline-none after:absolute after:inset-0 after:content-['']",
        )}
      >
        <div className={PHOTO_CLASS}>
          <div className="absolute inset-0 transition-transform duration-500 ease-out motion-safe:group-hover:scale-[1.04] motion-safe:group-data-lit:scale-[1.04] motion-reduce:transition-none">
            <ContentImage
              src={content.imageUrl}
              alt=""
              category={content.category}
              size="lg"
              sizes="(max-width: 767px) 50vw, 280px"
            />
          </div>
        </div>
        <div className={BODY_CLASS}>
          <h3 className="line-clamp-2 text-sm leading-5 font-semibold">
            {name}
          </h3>
          <p className="mt-0.5 text-[13px] leading-[18px] text-muted-foreground">
            {describe(content, hasRegion)}
          </p>
        </div>
      </Link>
      {(canAdd || inBasket) && (
        <div className={cn(ACTION_CLASS, "relative z-1 mt-auto")}>
          <button
            type="button"
            aria-label={`${name} ${actionLabel}`}
            aria-pressed={inBasket}
            // 흐리게만 한다. 정말 끄면 초점을 잃고 까닭도 알릴 수 없다.
            aria-disabled={isBlocked}
            onClick={toggle}
            className={cn(
              SMALL_BUTTON_CLASS,
              SCROLL_CLASS,
              "w-full aria-disabled:opacity-50",
              inBasket &&
                "border-transparent bg-muted shadow-none hover:bg-border",
            )}
          >
            {actionLabel}
          </button>
        </div>
      )}
    </article>
  );
}

const BLOCK_CLASS = "animate-pulse rounded bg-muted motion-reduce:animate-none";

// 카드와 같은 높이로 맞춰 목록이 도착해도 튀지 않는다. 목록(ul) 안에 넣는다.
export function PlaceCardSkeletons({ count }: { count: number }) {
  return Array.from({ length: count }, (_, i) => (
    <li
      // biome-ignore lint/suspicious/noArrayIndexKey: 고정 개수 자리표시라 순서와 식별자가 의미 없다
      key={i}
      aria-hidden="true"
      data-slot="place-skeleton"
      className={CARD_CLASS}
    >
      <div className={cn(PHOTO_CLASS, BLOCK_CLASS, "rounded-none")} />
      <div className={BODY_CLASS}>
        <div className={cn(BLOCK_CLASS, "my-[3px] h-3.5 w-3/4")} />
        <div className={cn(BLOCK_CLASS, "mt-2 mb-[3px] h-3 w-1/2")} />
      </div>
      <div className={ACTION_CLASS}>
        <div
          className={cn(
            BLOCK_CLASS,
            "h-8 rounded-md max-md:h-11 pointer-coarse:h-11",
          )}
        />
      </div>
    </li>
  ));
}
