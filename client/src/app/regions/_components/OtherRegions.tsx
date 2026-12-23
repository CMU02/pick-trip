import Link from "next/link";

import { SMALL_BUTTON_CLASS } from "@/components/surfaceStyles";
import { groupByArea } from "@/lib/regions";
import type { RegionArea } from "@/types/region";

export interface RegionLink {
  name: string;
  area: RegionArea;
  path: string;
}

// 검색 로봇이 모든 지역으로 옮겨 갈 수 있게, 지역이 늘어도 접지 않고 줄을 바꿔 놓는다.
export function OtherRegions({ regions }: { regions: RegionLink[] }) {
  if (regions.length === 0) return null;
  const groups = groupByArea(regions);

  return (
    <section aria-labelledby="other-regions-title" className="mt-12">
      <h2 id="other-regions-title" className="text-lg leading-7 font-semibold">
        다른 지역
      </h2>
      {groups.map((group) => (
        <div key={group.area} className="mt-3">
          {groups.length > 1 && (
            <h3 className="mb-2 text-[13px] leading-5 text-muted-foreground">
              {group.area}
            </h3>
          )}
          <ul className="flex flex-wrap gap-2">
            {group.regions.map((region) => (
              <li key={region.path}>
                <Link href={region.path} className={SMALL_BUTTON_CLASS}>
                  {region.name}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
