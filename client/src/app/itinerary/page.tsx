import type { Metadata } from "next";

import { KakaoMapsPreload } from "@/components/layout/KakaoMapsPreload";
import { REGIONS } from "@/types/region";

import { ItineraryClient } from "./_components/ItineraryClient";

// 입력한 조건에 따라 매번 달라지는 개인화 결과라 검색 결과에 노출될 이유가 없다.
export const metadata: Metadata = {
  title: "AI 일정 생성",
  robots: { index: false },
};

interface ItineraryPageProps {
  searchParams: Promise<{
    regions?: string;
    startDate?: string;
    nights?: string;
    companions?: string;
  }>;
}

export default async function ItineraryPage({
  searchParams,
}: ItineraryPageProps) {
  const {
    regions = "",
    startDate = "",
    nights = "0",
    companions = "",
  } = await searchParams;

  // 지역이 없거나 잘못된 링크는 바구니로 보내므로 SDK를 미리 받지 않는다.
  const [firstRegion] = regions.split(",");
  const canDrawMap = (REGIONS as readonly string[]).includes(firstRegion);

  return (
    <main className="@container flex flex-1 flex-col">
      {/* 하이드레이션을 기다리지 않고 HTML 파싱 시점부터 SDK를 받는다. */}
      {canDrawMap && <KakaoMapsPreload />}
      <ItineraryClient
        regions={regions}
        startDate={startDate}
        nights={nights}
        companions={companions}
      />
    </main>
  );
}
