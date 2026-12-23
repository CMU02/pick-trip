import type { Metadata } from "next";

import { PAGE_CLASS } from "@/components/PageHeading";
import { getStaticFirstContents } from "@/lib/firstContents";
import { regionNames } from "@/lib/regions";
import { SITE_URL } from "@/lib/site";
import { koreanDate } from "@/lib/weekPicks";
import { REGIONS } from "@/types/region";

import { ExploreGrid } from "./_components/ExploreGrid";

export const metadata: Metadata = {
  title: "콘텐츠 둘러보기",
  description: `여행 조건을 정하기 전에 ${regionNames()}의 관광지·맛집·축제·체험 콘텐츠를 자유롭게 둘러보세요.`,
  alternates: { canonical: new URL("/explore", SITE_URL).toString() },
};

// 첫 목록이 배포할 때의 내용으로 굳지 않게 한 시간마다 다시 만든다.
export const revalidate = 3600;

export default async function ExplorePage() {
  const startDate = koreanDate(new Date());
  const queryParams = { regions: [...REGIONS], startDate, nights: 0 };

  const { contents, total, error } = await getStaticFirstContents(queryParams);

  if (error) {
    return (
      <main className={PAGE_CLASS}>
        <p role="alert" className="py-16 text-center text-sm text-destructive">
          {error}
        </p>
      </main>
    );
  }

  return (
    <main className={PAGE_CLASS}>
      <ExploreGrid
        initialContents={contents}
        initialTotal={total}
        queryParams={queryParams}
      />
    </main>
  );
}
