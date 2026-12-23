import type { Metadata } from "next";

import { RegionView } from "../../../_components/RegionView";
import { buildRegionMetadata, getRegionPage } from "../../../_lib/regionPage";

interface Props {
  params: Promise<{ region: string; page: string }>;
}

export const revalidate = 3600;

// 빌드가 콘텐츠 API에 매달리지 않게 처음 요청받을 때 만든다. 빈 배열이라도 돌려줘야
// 만든 화면이 저장된다.
export function generateStaticParams(): { region: string; page: string }[] {
  return [];
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { region, page } = await params;
  return buildRegionMetadata(await getRegionPage(region, page));
}

export default async function RegionNextPage({ params }: Props) {
  const { region, page } = await params;
  return <RegionView {...(await getRegionPage(region, page))} />;
}
