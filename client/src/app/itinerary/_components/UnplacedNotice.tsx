import { useId } from "react";

import { DamiFace } from "@/components/DamiFace";
import type { UnplacedPlace } from "@/types/itinerary";

// 고른 장소 중 일정에 넣지 못한 것과 그 이유. AdjustmentsNotice와 같은 모양이고
// 그보다 위에 놓는다.
export function UnplacedNotice({ unplaced }: { unplaced: UnplacedPlace[] }) {
  const headingId = useId();
  if (unplaced.length === 0) return null;

  return (
    <section
      aria-labelledby={headingId}
      className="flex gap-3 rounded-lg border border-border px-4 py-4"
    >
      <DamiFace mood="thinking" className="size-8 flex-none rounded-full" />
      <div className="min-w-0">
        <h2 id={headingId} className="text-sm leading-5 font-medium">
          일정에 넣지 못한 장소
        </h2>
        <ul className="mt-1 flex flex-col gap-2 text-sm leading-5">
          {unplaced.map((place) => (
            <li key={place.contentId}>
              <p>{place.title}</p>
              <p className="text-muted-foreground">{place.message}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
