import Link from "next/link";

import { SMALL_BUTTON_CLASS } from "@/components/surfaceStyles";
import { regionPath } from "@/lib/regionPages";
import { cn } from "@/lib/utils";
import type { Region } from "@/types/region";

interface PageLinksProps {
  region: Region;
  page: number;
  pageCount: number;
}

export function PageLinks({ region, page, pageCount }: PageLinksProps) {
  if (pageCount <= 1) return null;

  return (
    <nav aria-label="목록 쪽 이동" className="mt-8">
      <ol className="flex flex-wrap justify-center gap-2">
        {Array.from({ length: pageCount }, (_, i) => i + 1).map((number) => {
          const isCurrent = number === page;
          return (
            <li key={number}>
              <Link
                href={regionPath(region, number)}
                aria-label={`${number}쪽`}
                aria-current={isCurrent ? "page" : undefined}
                className={cn(
                  SMALL_BUTTON_CLASS,
                  "min-w-8 px-2 tabular-nums",
                  isCurrent &&
                    "border-transparent bg-muted font-semibold shadow-none",
                )}
              >
                {number}
              </Link>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
