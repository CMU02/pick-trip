import { CARD_CLASS } from "@/components/surfaceStyles";
import { cn } from "@/lib/utils";

/** 왼쪽 목록과 오른쪽 바구니의 두 열. BasketLayout과 자리표시가 같이 쓴다. */
export const BASKET_LAYOUT_CLASS =
  "grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px] xl:grid-cols-[minmax(0,1fr)_348px] xl:gap-8";

/**
 * 위의 lg와 같은 기준. px로 적으면 브라우저 글꼴을 키웠을 때 CSS와 어긋나, 오른쪽
 * 바구니도 서랍도 없는 폭이 생긴다.
 */
export const WIDE_QUERY = "(min-width: 64rem)";

/**
 * 장소 카드가 놓이는 격자. @container 안에서 폭에 따라 1~3열이 된다. 320px 화면에서는
 * 두 열로 나누면 담기와 찜 버튼이 카드에 들어가지 않는다.
 */
export const PLACE_GRID_CLASS =
  "grid gap-3 @min-[300px]:grid-cols-2 @min-[560px]:grid-cols-3 @min-[560px]:gap-x-5 @min-[560px]:gap-y-6";

const BLOCK_CLASS = "animate-pulse rounded bg-muted motion-reduce:animate-none";

// RecommendedCard와 같은 높이로 맞춰 목록이 도착해도 튀지 않는다.
export function PlaceSkeletons({ count }: { count: number }) {
  return Array.from({ length: count }, (_, i) => (
    <div
      // biome-ignore lint/suspicious/noArrayIndexKey: 고정 개수 자리표시라 순서와 식별자가 의미 없다
      key={i}
      aria-hidden="true"
      className={CARD_CLASS}
    >
      <div className={cn(BLOCK_CLASS, "h-[148px] rounded-none")} />
      <div className="px-3 pt-3 sm:px-4 sm:pt-4">
        <div className={cn(BLOCK_CLASS, "my-[3px] h-3.5 w-3/4")} />
        <div className={cn(BLOCK_CLASS, "mt-2 mb-[3px] h-3 w-1/2")} />
      </div>
      <div className="p-3 sm:p-4">
        <div
          className={cn(
            BLOCK_CLASS,
            "h-8 rounded-md max-md:h-11 pointer-coarse:h-11",
          )}
        />
      </div>
    </div>
  ));
}

interface BrowseSkeletonProps {
  /** 지역 선택과 검색 줄이 있는 화면인지. */
  hasFilter?: boolean;
}

/** 목록 화면 전체의 자리표시. */
export function BrowseSkeleton({ hasFilter = true }: BrowseSkeletonProps) {
  return (
    <div aria-hidden="true" className="flex flex-col gap-7 md:gap-9">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <div className={cn(BLOCK_CLASS, "h-8 w-44 md:h-9")} />
          <div className={cn(BLOCK_CLASS, "mt-1.5 h-6 w-64 max-w-full")} />
        </div>
        {hasFilter && (
          <div className={cn(BLOCK_CLASS, "h-11 w-36 rounded-md")} />
        )}
      </div>
      <div className={BASKET_LAYOUT_CLASS}>
        <div className="@container min-w-0">
          {hasFilter && (
            <>
              <div
                className={cn(
                  BLOCK_CLASS,
                  "h-[108px] rounded-lg @min-[620px]:h-9",
                )}
              />
              <div className={cn(BLOCK_CLASS, "my-5 h-5 w-20")} />
            </>
          )}
          <div className={PLACE_GRID_CLASS}>
            <PlaceSkeletons count={9} />
          </div>
        </div>
        <div className="hidden lg:block">
          <div className={cn(CARD_CLASS, "h-[190px]")}>
            <div className={cn(BLOCK_CLASS, "mx-6 mt-6 h-5 w-20")} />
            <div className={cn(BLOCK_CLASS, "mx-6 mt-3 h-4 w-48")} />
          </div>
        </div>
      </div>
    </div>
  );
}
