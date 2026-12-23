"use client";

import { ContentBrowser } from "@/components/ContentBrowser";
import type { ContentQueryParams } from "@/hooks/useLoadMoreContents";
import type { Content } from "@/types/content";

import { ExploreCard } from "./ExploreCard";

interface ExploreGridProps {
  initialContents: Content[];
  initialTotal: number;
  queryParams: ContentQueryParams;
}

// 조건 없이 둘러보는 목록이라 바구니의 주된 버튼은 일정 만들기가 아니라 바구니 보기다.
export function ExploreGrid({
  initialContents,
  initialTotal,
  queryParams,
}: ExploreGridProps) {
  return (
    <ContentBrowser
      initialContents={initialContents}
      initialTotal={initialTotal}
      queryParams={queryParams}
      title={(regionName) =>
        regionName ? `${regionName}에서 가 볼 곳` : "가 볼 곳"
      }
      description="마음에 드는 곳을 담으면 일정으로 이어 드려요."
      renderCard={(content, hasRegion) => (
        <ExploreCard key={content.id} content={content} hasRegion={hasRegion} />
      )}
      detailHref={(contentId) => `/contents/${contentId}?from=explore`}
    />
  );
}
