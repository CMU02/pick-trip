import { regionPath } from "@/lib/regionPages";
import {
  REGION_AREAS,
  REGION_IMAGE_URLS,
  REGION_LABELS,
  REGIONS,
  type Region,
  type RegionArea,
} from "@/types/region";

export const COVER_PAGE_SIZE = 3;

export interface CoverRegion {
  id: string;
  name: string;
  area: RegionArea;
  highlights: string[];
  imageUrl: string;
  imageAlt: string;
  href: string;
}

type CoverDetail = Pick<CoverRegion, "highlights" | "imageUrl" | "imageAlt">;

// 지역을 늘릴 때 빠뜨리지 않도록 Record로 둔다. Region에 값을 더하면 여기서
// 타입 오류가 난다.
const COVER_DETAILS: Record<Region, CoverDetail> = {
  HADONG: {
    highlights: ["녹차체험", "섬진강", "십리벚꽃길"],
    imageUrl:
      "https://tong.visitkorea.or.kr/cms/resource/29/3589529_image2_1.jpg",
    imageAlt: "산을 배경으로 이어지는 악양면의 녹차밭",
  },
  YEONGJU: {
    highlights: ["부석사", "소수서원", "무섬마을"],
    imageUrl:
      "https://tong.visitkorea.or.kr/cms/resource/48/3105948_image2_1.jpg",
    imageAlt: "산자락에 자리 잡은 국립산림치유원",
  },
  YECHEON: {
    highlights: ["회룡포", "삼강주막", "곤충생태원"],
    imageUrl: REGION_IMAGE_URLS.YECHEON,
    imageAlt: "내성천이 마을을 휘감아 도는 회룡포",
  },
};

export const COVER_REGIONS: CoverRegion[] = REGIONS.map((region) => ({
  id: region,
  name: REGION_LABELS[region],
  area: REGION_AREAS[region],
  href: regionPath(region),
  ...COVER_DETAILS[region],
}));

// 표지 제목. 지역이 한 화면에 다 들어가는 동안만 이름을 나열한다.
export function coverTitle(regions: CoverRegion[]): [string, string] {
  if (regions.length > COVER_PAGE_SIZE) {
    return ["가고 싶은 곳을 고르면", "여행 일정이 돼요"];
  }
  return [
    `${regions.map((region) => region.name).join(", ")}에서`,
    "고른 곳을 여행 일정으로",
  ];
}

export interface CoverIndexGroup {
  area: RegionArea;
  regions: { id: string; name: string; page: number }[];
}

export function groupByArea(regions: CoverRegion[]): CoverIndexGroup[] {
  const indexed = regions.map((region, i) => ({
    id: region.id,
    name: region.name,
    area: region.area,
    page: Math.floor(i / COVER_PAGE_SIZE),
  }));
  return (["국내", "해외"] as const)
    .map((area) => ({
      area,
      regions: indexed
        .filter((region) => region.area === area)
        .map(({ id, name, page }) => ({ id, name, page })),
    }))
    .filter((group) => group.regions.length > 0);
}
