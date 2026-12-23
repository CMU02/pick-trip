import Link from "next/link";

import { LinkPendingSpinner } from "@/components/LinkPending";
import {
  CARD_CLASS,
  CARD_HEAD_CLASS,
  FOCUS_CLASS,
} from "@/components/surfaceStyles";
import { regionPath } from "@/lib/regionPages";
import { cn } from "@/lib/utils";
import { CATEGORY_LABELS, type Content } from "@/types/content";
import { REGION_LABELS, type Region } from "@/types/region";

interface RegionContentsProps {
  region: Region;
  contents: Content[];
}

// 안쪽에 그려야 카드의 overflow-hidden에 초점 테두리가 잘리지 않는다.
const ROW_CLASS = cn(
  "group flex min-h-11 items-center gap-3 px-5 py-2.5 text-sm hover:bg-accent @sm:px-6",
  FOCUS_CLASS,
  "focus-visible:-outline-offset-2",
);

export function RegionContents({ region, contents }: RegionContentsProps) {
  const regionLabel = REGION_LABELS[region];

  return (
    <section className={cn(CARD_CLASS, "@container min-w-0")}>
      <div className={CARD_HEAD_CLASS}>
        <h2 className="text-base font-semibold">{regionLabel}의 다른 콘텐츠</h2>
      </div>
      <ul className="divide-y divide-border border-t border-border">
        {contents.map((content) => (
          <li key={content.id}>
            <Link href={`/contents/${content.id}`} className={ROW_CLASS}>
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
      <div className="border-t border-border">
        <Link
          href={regionPath(region)}
          className={cn(ROW_CLASS, "font-medium")}
        >
          <span className="group-hover:underline">
            {regionLabel} 콘텐츠 모두 보기
            <LinkPendingSpinner />
          </span>
        </Link>
      </div>
    </section>
  );
}
