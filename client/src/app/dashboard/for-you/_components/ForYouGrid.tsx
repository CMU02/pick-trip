"use client";

import { ContentBrowser } from "@/components/ContentBrowser";
import type { ContentQueryParams } from "@/hooks/useLoadMoreContents";
import type { Content } from "@/types/content";
import { ALL_REGIONS_QUERY } from "@/types/region";

import { ForYouCard } from "./ForYouCard";

interface ForYouGridProps {
  nickname?: string;
  initialContents: Content[];
  initialTotal: number;
  queryParams: ContentQueryParams;
}

// ExploreGrid와 동일한 구조 — 제목/필터/그리드/더보기/바구니는 ContentBrowser가 맡고,
// 카드만 ForYouCard(찜+담기 액션)로 주입한다. 지역은 고를 때 서버 재요청,
// 카테고리/검색어는 클라이언트 필터다.
export function ForYouGrid({
  nickname,
  initialContents,
  initialTotal,
  queryParams,
}: ForYouGridProps) {
  return (
    <ContentBrowser
      initialContents={initialContents}
      initialTotal={initialTotal}
      queryParams={queryParams}
      title={() => (nickname ? `${nickname}님을 위한 추천` : "추천 장소")}
      description="마음에 드는 곳을 담으면 일정으로 이어 드려요."
      renderCard={(content, hasRegion) => (
        <ForYouCard key={content.id} content={content} hasRegion={hasRegion} />
      )}
      detailHref={(contentId) => `/contents/${contentId}?from=for-you`}
      generateHref={`/select/conditions?regions=${ALL_REGIONS_QUERY}`}
    />
  );
}
