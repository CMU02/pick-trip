import type { Metadata } from "next";

import { getFirstContents } from "@/lib/firstContents";
import { SITE_URL } from "@/lib/site";
import { REGIONS } from "@/types/region";

import { ExploreGrid } from "./_components/ExploreGrid";

export const metadata: Metadata = {
  title: "콘텐츠 둘러보기",
  description:
    "여행 조건을 정하기 전에 하동, 영주, 예천의 관광지·맛집·축제·체험 콘텐츠를 자유롭게 둘러보세요.",
  alternates: { canonical: new URL("/explore", SITE_URL).toString() },
};

export default async function ExplorePage() {
  const startDate = new Date().toISOString().split("T")[0];
  const queryParams = { regions: [...REGIONS], startDate, nights: 0 };

  const { contents, total, error } = await getFirstContents(queryParams);

  if (error) {
    return (
      <main className="mx-auto w-full max-w-7xl px-4 py-10">
        <p className="py-16 text-center text-sm text-destructive">{error}</p>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-10">
      <ExploreGrid
        initialContents={contents}
        initialTotal={total}
        queryParams={queryParams}
      />
    </main>
  );
}
