import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";

import { getStaticRegionContents } from "@/lib/regionContents";
import {
  REGION_PAGE_SIZE,
  regionFromSlug,
  regionPageCount,
  regionPath,
} from "@/lib/regionPages";
import { SITE_URL } from "@/lib/site";
import type { Content } from "@/types/content";
import { REGION_IMAGE_URLS, REGION_LABELS, type Region } from "@/types/region";

import { REGION_INTROS } from "./regionIntros";

export interface RegionPage {
  region: Region;
  page: number;
  /** 그 지역의 모든 콘텐츠. 빌드 중에 불러오지 못했으면 null. */
  contents: Content[] | null;
}

// 메타데이터와 본문이 함께 부르므로 요청마다 한 번만 불러온다.
const loadContents = cache(getStaticRegionContents);

// 첫 장은 번호 없는 주소 하나로만 연다. "02"처럼 달리 적은 번호도 받지 않는다.
function parseNextPage(slug: string): number | null {
  return /^[1-9]\d*$/.test(slug) && slug !== "1" ? Number(slug) : null;
}

/** 주소에 맞는 장을 찾는다. 없는 지역이나 장이면 404로 끝낸다. */
export async function getRegionPage(
  regionSlug: string,
  pageSlug?: string,
): Promise<RegionPage> {
  const region = regionFromSlug(regionSlug);
  const page = pageSlug === undefined ? 1 : parseNextPage(pageSlug);
  if (!region || !page) notFound();

  const contents = await loadContents(region);
  if (contents && page > regionPageCount(contents.length)) notFound();

  return { region, page, contents };
}

export function regionPageTitle(region: Region, page: number): string {
  const title = `${REGION_LABELS[region]} 여행, 가 볼 만한 곳`;
  return page > 1 ? `${title} ${page}쪽` : title;
}

export function pageContents(contents: Content[], page: number): Content[] {
  return contents.slice((page - 1) * REGION_PAGE_SIZE, page * REGION_PAGE_SIZE);
}

export function buildRegionMetadata({ region, page }: RegionPage): Metadata {
  return {
    title: regionPageTitle(region, page),
    description:
      page > 1
        ? `${REGION_LABELS[region]}에서 둘러볼 곳 목록 ${page}쪽이에요. 관광지, 음식, 문화, 자연 콘텐츠를 살펴보고 마음에 드는 곳을 여행 일정에 담아보세요.`
        : REGION_INTROS[region].description,
    alternates: {
      canonical: new URL(regionPath(region, page), SITE_URL).toString(),
    },
    openGraph: {
      type: "website",
      siteName: "PickTrip",
      locale: "ko_KR",
      url: "./",
      images: [REGION_IMAGE_URLS[region]],
    },
  };
}
