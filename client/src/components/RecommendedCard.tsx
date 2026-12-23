"use client";

import Link from "next/link";

import { ContentCardActions } from "@/components/ContentCardActions";
import { ContentImage } from "@/components/ContentImage";
import { CARD_CLASS } from "@/components/surfaceStyles";
import { cn } from "@/lib/utils";
import { townOf } from "@/lib/weekPicks";
import { CATEGORY_LABELS, type Content } from "@/types/content";
import { REGION_LABELS } from "@/types/region";

interface RecommendedCardProps {
  content: Content;
  // 상세 페이지로 이동이 필요한 화면(예: /favorites)에서만 전달한다. 없으면 비클릭 카드.
  detailHref?: string;
  /** 여러 지역이 섞인 목록이면 켠다. 끄면 읍·면만 보여 준다. */
  hasRegion?: boolean;
  hasFavorite?: boolean;
}

// "문화 · 하동 화개면". 한 지역만 볼 때는 "문화 · 화개면".
function describe(content: Content, hasRegion: boolean): string {
  const town = townOf(content.address);
  const regionName = REGION_LABELS[content.region];
  const place = hasRegion || !town ? `${regionName} ${town}`.trim() : town;
  return [content.category && CATEGORY_LABELS[content.category], place]
    .filter(Boolean)
    .join(" · ");
}

// 목록 화면이 함께 쓰는 장소 카드. 링크를 카드 전체로 넓히고(after:inset-0) 담기와 찜은
// 그 위에 띄워, 버튼을 눌렀을 때 상세로 넘어가지 않게 한다.
export function RecommendedCard({
  content,
  detailHref,
  hasRegion = true,
  hasFavorite,
}: RecommendedCardProps) {
  const body = (
    <>
      <div className="relative h-[148px] overflow-hidden bg-muted">
        <div className="absolute inset-0 transition-transform duration-500 ease-out motion-safe:group-hover:scale-[1.04]">
          <ContentImage
            src={content.imageUrl}
            alt=""
            category={content.category}
            size="lg"
            sizes="(max-width: 1023px) 50vw, 300px"
          />
        </div>
      </div>
      <div className="px-3 pt-3 sm:px-4 sm:pt-4">
        <h3 className="line-clamp-2 text-sm leading-5 font-semibold">
          {content.name}
        </h3>
        <p className="mt-0.5 text-[13px] leading-[18px] text-muted-foreground">
          {describe(content, hasRegion)}
        </p>
      </div>
    </>
  );

  return (
    <article
      className={cn(
        CARD_CLASS,
        "relative flex h-full flex-col",
        detailHref &&
          "group has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-foreground",
      )}
    >
      {detailHref ? (
        <Link
          href={detailHref}
          className="block outline-none after:absolute after:inset-0 after:content-['']"
        >
          {body}
        </Link>
      ) : (
        body
      )}
      <div className="relative z-1 mt-auto p-3 sm:p-4">
        <ContentCardActions content={content} hasFavorite={hasFavorite} />
      </div>
    </article>
  );
}
