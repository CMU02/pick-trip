import type { Metadata } from "next";

import { retryDuringBuild } from "@/lib/staticBuild";
import {
  koreanDate,
  pickWeekContents,
  weekPage,
  weekRegion,
} from "@/lib/weekPicks";
import { getContents } from "@/services/contentService";
import type { Content } from "@/types/content";

import { HomeClient } from "./_components/HomeClient";

// 로그인한 사용자의 화면이라 검색 결과에 노출될 이유가 없다.
export const metadata: Metadata = {
  title: "홈",
  robots: { index: false },
};

// "이번 주" 소개가 배포한 날에 멈추지 않도록 랜딩과 같은 주기로 다시 만든다.
export const revalidate = 3600;

// 목록을 못 받으면 추천 카드만 빠지고 홈의 나머지는 그대로 보인다.
async function getWeekPicks(): Promise<Content[]> {
  const now = new Date();
  try {
    const { contents } = await retryDuringBuild(() =>
      getContents({
        regions: [weekRegion(now)],
        startDate: koreanDate(now),
        nights: 0,
        page: weekPage(now),
      }),
    );
    return pickWeekContents(contents);
  } catch {
    return [];
  }
}

export default async function DashboardPage() {
  return (
    <main>
      <HomeClient picks={await getWeekPicks()} />
    </main>
  );
}
