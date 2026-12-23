import Link from "next/link";

import { FOCUS_CLASS } from "@/components/surfaceStyles";
import type { Crumb } from "@/lib/jsonLd";
import { cn } from "@/lib/utils";

/** 마지막 항목이 지금 화면이다. */
export function Breadcrumb({ crumbs }: { crumbs: Crumb[] }) {
  return (
    <nav aria-label="현재 위치" className="mb-2 md:mb-4">
      <ol className="flex flex-wrap items-center gap-x-1.5 text-[13px] leading-5 text-muted-foreground">
        {crumbs.map(({ name, path }, i) =>
          i === crumbs.length - 1 ? (
            <li key={path} aria-current="page" className="text-foreground">
              {name}
            </li>
          ) : (
            <li key={path} className="flex items-center gap-x-1.5">
              <Link
                href={path}
                className={cn(
                  "flex items-center rounded-sm hover:text-foreground max-md:min-h-11 max-md:min-w-11",
                  FOCUS_CLASS,
                )}
              >
                {name}
              </Link>
              <span aria-hidden="true">›</span>
            </li>
          ),
        )}
      </ol>
    </nav>
  );
}
