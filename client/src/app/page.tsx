import type { Metadata } from "next";
import { Suspense } from "react";
import { JsonLd } from "@/components/JsonLd";
import { COVER_REGIONS } from "@/lib/coverRegions";
import { buildSiteJsonLd } from "@/lib/jsonLd";
import { OPEN_GRAPH } from "@/lib/openGraph";
import { regionNames } from "@/lib/regions";
import { SITE_URL } from "@/lib/site";
import { ClosingCta } from "./_components/ClosingCta";
import { Cover } from "./_components/Cover";
import { DayStory } from "./_components/DayStory";
import { LoginGuide } from "./_components/LoginGuide";
import styles from "./_components/landing.module.css";
import { PlaceFacts } from "./_components/PlaceFacts";
import { WeekFilm } from "./_components/WeekFilm";

// title은 루트 layout의 title.default를 그대로 쓴다. (같은 세그먼트라 template 미적용)
export const metadata: Metadata = {
  description: `${regionNames()}의 여행 콘텐츠를 둘러보고 AI가 만든 맞춤 여행 일정을 받아보세요.`,
  alternates: { canonical: new URL("/", SITE_URL).toString() },
  // layout의 "./"는 ISR로 다시 만들 때 "/index"로 풀린다.
  openGraph: { ...OPEN_GRAPH, url: "/" },
};

// "이번 주" 소개가 배포한 날에 멈추지 않도록 한 시간마다 다시 만든다. 그 순간
// 콘텐츠 API가 실패하면 소개 섹션이 빠진 채 저장되므로 주기를 길게 두지 않는다.
export const revalidate = 3600;

export default function Home() {
  return (
    <>
      <JsonLd data={buildSiteJsonLd()} />
      <main className={styles.root}>
        <Cover regions={COVER_REGIONS} />
        <DayStory />
        <Suspense fallback={null}>
          <WeekFilm />
        </Suspense>
        <PlaceFacts />
        <ClosingCta />
        <LoginGuide />
      </main>
    </>
  );
}
