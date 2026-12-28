import type { Metadata } from "next";

import { getStaticFirstContents } from "@/lib/firstContents";
import { regionNames } from "@/lib/regions";
import { SITE_URL } from "@/lib/site";
import { koreanDate } from "@/lib/weekPicks";
import { REGIONS } from "@/types/region";

import { ExploreClient } from "./_components/ExploreClient";

export const metadata: Metadata = {
  title: "콘텐츠 둘러보기",
  description: `여행 조건을 정하기 전에 ${regionNames()}의 관광지·맛집·축제·체험 콘텐츠를 자유롭게 둘러보세요.`,
  alternates: { canonical: new URL("/explore", SITE_URL).toString() },
};

// 첫 목록이 배포할 때의 내용으로 굳지 않게 한 시간마다 다시 만든다.
export const revalidate = 3600;

export default async function ExplorePage() {
  const startDate = koreanDate(new Date());
  const { contents, total, error } = await getStaticFirstContents({
    regions: [...REGIONS],
    startDate,
    nights: 0,
  });

  // 받지 못했으면 오류를 굳히지 않고 브라우저가 처음부터 받게 한다. 본문의 폭은 옆에
  // 지도가 있는지에 따라 달라 화면 틀이 정한다.
  return (
    <main className="flex flex-1 flex-col">
      <ExploreClient
        seed={error ? null : { contents, total }}
        startDate={startDate}
      />
    </main>
  );
}
