import { REGIONS, type Region } from "@/types/region";

/** 지역 소개 페이지 한 장에 싣는 콘텐츠 수. */
export const REGION_PAGE_SIZE = 24;

/** 지역 소개 페이지의 주소. 첫 장은 번호 없이 쓴다. */
export function regionPath(region: Region, page = 1): string {
  const base = `/regions/${region.toLowerCase()}`;
  return page > 1 ? `${base}/page/${page}` : base;
}

/** 주소의 지역 이름을 지역 코드로 바꾼다. 소문자로 적은 이름만 받아 주소를 하나로 둔다. */
export function regionFromSlug(slug: string): Region | null {
  return REGIONS.find((region) => region.toLowerCase() === slug) ?? null;
}

export function regionPageCount(total: number): number {
  return Math.max(1, Math.ceil(total / REGION_PAGE_SIZE));
}

/**
 * 우리가 다루는 지역인지. 상세 API는 다른 지역의 관광지 번호도 받아 주고, 그때는
 * 지역을 비워 보낸다.
 */
export function isServiceRegion(region: Region | null): region is Region {
  return REGIONS.some((known) => known === region);
}
