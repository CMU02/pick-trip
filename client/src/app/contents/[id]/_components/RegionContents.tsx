import Link from "next/link";

import { LinkPendingSpinner } from "@/components/LinkPending";
import { FOCUS_CLASS } from "@/components/surfaceStyles";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { CATEGORY_LABELS, type Content } from "@/types/content";
import { REGION_LABELS, type Region } from "@/types/region";

import { SECTION_CLASS, SECTION_TITLE_CLASS } from "./sectionStyles";

interface RegionContentsProps {
  region: Region;
  contents: Content[];
}

/** 같은 지역의 다른 곳. 모든 상세가 링크를 받도록 서버가 그린다. */
export function RegionContents({ region, contents }: RegionContentsProps) {
  const regionLabel = REGION_LABELS[region];

  return (
    <section className={SECTION_CLASS}>
      <h2 className={SECTION_TITLE_CLASS}>{regionLabel}에서 더 둘러보기</h2>
      <ul className="mt-1 divide-y divide-border">
        {contents.map((content) => (
          <li key={content.id}>
            <Link
              href={`/contents/${content.id}`}
              className={cn(
                FOCUS_CLASS,
                "group flex min-h-11 items-center gap-3 rounded-sm py-2.5 text-sm",
              )}
            >
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere] group-hover:underline">
                {content.name}
                <LinkPendingSpinner />
              </span>
              {content.category && (
                <span className="flex-none text-[13px] text-muted-foreground">
                  {CATEGORY_LABELS[content.category]}
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
      <Button asChild variant="outline" className="mt-3 w-full">
        <Link href={`/explore?region=${region}`}>
          {regionLabel} 콘텐츠 모두 보기
          <LinkPendingSpinner />
        </Link>
      </Button>
    </section>
  );
}
