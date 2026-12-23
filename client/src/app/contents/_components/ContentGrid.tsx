"use client";

import Link from "next/link";

import { ContentBrowser } from "@/components/ContentBrowser";
import { Button } from "@/components/ui/button";
import type { ContentQueryParams } from "@/hooks/useLoadMoreContents";
import type { Content } from "@/types/content";
import { ALL_REGIONS_QUERY } from "@/types/region";

import { ContentCard } from "./ContentCard";

interface ContentGridProps {
  initialContents: Content[];
  initialTotal: number;
  queryParams: ContentQueryParams;
  itineraryHref: string;
  conditionLine: string;
}

export function ContentGrid({
  initialContents,
  initialTotal,
  queryParams,
  itineraryHref,
  conditionLine,
}: ContentGridProps) {
  return (
    <ContentBrowser
      initialContents={initialContents}
      initialTotal={initialTotal}
      queryParams={queryParams}
      title={() => "마음에 드는 곳을 담아 보세요"}
      description={conditionLine}
      actions={
        // 고른 지역만 넘기면 조건 화면이 지역을 못 바꾸게 하므로 전체를 넘긴다.
        <Button asChild variant="outline">
          <Link href={`/select/conditions?regions=${ALL_REGIONS_QUERY}`}>
            조건 바꾸기
          </Link>
        </Button>
      }
      renderCard={(content, hasRegion) => (
        <ContentCard key={content.id} content={content} hasRegion={hasRegion} />
      )}
      detailHref={(contentId) => `/contents/${contentId}`}
      generateHref={itineraryHref}
    />
  );
}
