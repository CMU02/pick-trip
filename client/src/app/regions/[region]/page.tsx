import type { Metadata } from "next";

import { REGIONS } from "@/types/region";

import { RegionView } from "../_components/RegionView";
import { buildRegionMetadata, getRegionPage } from "../_lib/regionPage";

interface Props {
  params: Promise<{ region: string }>;
}

export const revalidate = 3600;

export function generateStaticParams() {
  return REGIONS.map((region) => ({ region: region.toLowerCase() }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { region } = await params;
  return buildRegionMetadata(await getRegionPage(region));
}

// 이 라우트와 아래 page/[page]에는 loading.tsx를 두지 않는다. 있으면 200이 먼저 나가
// 없는 주소를 404로 응답할 수 없다. (docs/adr/client/0001)
export default async function RegionFirstPage({ params }: Props) {
  const { region } = await params;
  return <RegionView {...(await getRegionPage(region))} />;
}
