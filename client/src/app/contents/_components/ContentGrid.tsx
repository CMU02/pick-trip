"use client";

import Link from "next/link";

import { ContentBrowser } from "@/components/ContentBrowser";
import { Button } from "@/components/ui/button";
import type { ContentQueryParams } from "@/hooks/useLoadMoreContents";
import type { Content } from "@/types/content";

import { ContentCard } from "./ContentCard";

interface ContentGridProps {
  initialContents: Content[];
  initialTotal: number;
  queryParams: ContentQueryParams;
  conditionLine: string;
}

export function ContentGrid({
  initialContents,
  initialTotal,
  queryParams,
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
        <Button asChild variant="outline">
          <Link href="/basket">여행 조건 정하기</Link>
        </Button>
      }
      renderCard={(content, hasRegion) => (
        <ContentCard key={content.id} content={content} hasRegion={hasRegion} />
      )}
    />
  );
}
