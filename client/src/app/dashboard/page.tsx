import type { Metadata } from "next";

import { canBuildWithoutContents, retryDuringBuild } from "@/lib/staticBuild";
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

async function loadPicks(now: Date, page: number): Promise<Content[]> {
  const { contents } = await getContents({
    regions: [weekRegion(now)],
    startDate: koreanDate(now),
    nights: 0,
    page,
  });
  return pickWeekContents(contents);
}

// 다시 만들다 실패하면 던져서, 추천이 빠진 홈이 한 시간 동안 굳지 않고 Next가 앞서 만든
// 화면을 계속 내주게 한다(lib/firstContents.ts의 getStaticFirstContents와 같다).
async function getWeekPicks(): Promise<Content[]> {
  const now = new Date();
  const page = weekPage(now);
  try {
    return await retryDuringBuild(async () => {
      const picks = await loadPicks(now, page);
      // 장소가 적은 지역은 뒤쪽 묶음이 비어 있다.
      return picks.length > 0 || page === 0 ? picks : loadPicks(now, 0);
    });
  } catch (err) {
    if (!canBuildWithoutContents()) throw err;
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
