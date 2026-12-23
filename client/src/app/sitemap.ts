import type { MetadataRoute } from "next";

import { getStaticRegionContents } from "@/lib/regionContents";
import { regionPageCount, regionPath } from "@/lib/regionPages";
import { PUBLIC_PATHS, SITE_URL } from "@/lib/site";
import { REGIONS } from "@/types/region";

// 빌드 중에 한 지역이 빠진 채 만들어져도 오래 남지 않게 지역 페이지와 같은 주기로 다시
// 만든다.
export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const regions = await Promise.all(
    REGIONS.map(async (region) => ({
      region,
      // 빌드 중에 불러오지 못한 지역은 첫 장 주소만 낸다.
      contents: (await getStaticRegionContents(region)) ?? [],
    })),
  );

  const paths = [
    ...PUBLIC_PATHS,
    ...regions.flatMap(({ region, contents }) =>
      Array.from({ length: regionPageCount(contents.length) }, (_, i) =>
        regionPath(region, i + 1),
      ),
    ),
    ...regions.flatMap(({ contents }) =>
      contents.map(({ id }) => `/contents/${id}`),
    ),
  ];

  // 실제 최종 수정일을 알 수 있는 경로가 없으므로 lastModified는 넣지 않는다.
  return [...new Set(paths)].map((path) => ({
    url: new URL(path, SITE_URL).toString(),
  }));
}
