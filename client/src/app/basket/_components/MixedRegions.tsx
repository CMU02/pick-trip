import { useId } from "react";

import { SMALL_BUTTON_CLASS } from "@/components/surfaceStyles";
import { cn } from "@/lib/utils";
import type { BasketItem } from "@/types/basket";
import { REGION_LABELS, REGIONS, type Region } from "@/types/region";

interface MixedRegionsProps {
  items: BasketItem[];
  isBlocked: boolean;
  onPick: (region: Region) => void;
}

/** 일정은 한 지역으로만 만들 수 있어, 여러 지역을 담아 두었으면 하나를 고르게 한다. */
export function MixedRegions({ items, isBlocked, onPick }: MixedRegionsProps) {
  const headingId = useId();
  const counts = REGIONS.map((region) => ({
    region,
    count: items.filter((item) => item.content.region === region).length,
  })).filter(({ count }) => count > 0);

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <div>
        <h2 id={headingId} className="text-base leading-6 font-semibold">
          여러 지역이 함께 담겨 있어요
        </h2>
        <p className="text-sm text-muted-foreground">
          일정은 한 지역으로 만들어요. 고른 지역만 남기고 나머지는 빼 드려요.
        </p>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {counts.map(({ region, count }) => (
          <button
            key={region}
            type="button"
            aria-disabled={isBlocked || undefined}
            className={cn(
              SMALL_BUTTON_CLASS,
              "shadow-none aria-disabled:opacity-50",
            )}
            onClick={() => onPick(region)}
          >
            {REGION_LABELS[region]} {count}곳
          </button>
        ))}
      </div>
    </section>
  );
}
