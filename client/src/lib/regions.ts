import {
  REGION_AREAS,
  REGION_LABELS,
  REGIONS,
  type Region,
  type RegionArea,
} from "@/types/region";

export interface RegionOption {
  id: string;
  name: string;
  area: RegionArea;
}

export function toRegionOptions(regions: readonly Region[]): RegionOption[] {
  return regions.map((region) => ({
    id: region,
    name: REGION_LABELS[region],
    area: REGION_AREAS[region],
  }));
}

/** 국내, 해외 순으로 묶는다. 지역이 없는 묶음은 뺀다. */
export function groupByArea<T extends { area: RegionArea }>(
  regions: T[],
): { area: RegionArea; regions: T[] }[] {
  return (["국내", "해외"] as const)
    .map((area) => ({
      area,
      regions: regions.filter((region) => region.area === area),
    }))
    .filter((group) => group.regions.length > 0);
}

const MAX_LISTED_REGIONS = 3;

/**
 * 문장에 넣을 지역 이름. 몇 곳 안 되면 "하동, 영주, 예천"처럼 나열하고, 늘어나면
 * "하동 등 8개 지역"으로 줄인다.
 */
export function regionNames(
  separator = ", ",
  regions: readonly Region[] = REGIONS,
): string {
  const names = regions.map((region) => REGION_LABELS[region]);
  return names.length > MAX_LISTED_REGIONS
    ? `${names[0]} 등 ${names.length}개 지역`
    : names.join(separator);
}
