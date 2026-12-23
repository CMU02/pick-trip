import type { Metadata } from "next";
import Link from "next/link";

import { PAGE_CLASS, PageHeading } from "@/components/PageHeading";
import { FOCUS_CLASS } from "@/components/surfaceStyles";
import { SITE_URL } from "@/lib/site";

import { FaqAccordion } from "./_components/FaqAccordion";
import { FaqSidebar } from "./_components/FaqSidebar";
import { buildFaqJsonLd } from "./_lib/faqs";

export const metadata: Metadata = {
  title: "자주 묻는 질문",
  description:
    "PickTrip 이용, AI 일정 생성, 콘텐츠 정보, 계정에 대해 자주 묻는 질문과 답변을 모았습니다.",
  alternates: { canonical: new URL("/faq", SITE_URL).toString() },
};

export default function FaqPage() {
  const jsonLd = buildFaqJsonLd();

  return (
    <main className={PAGE_CLASS}>
      {/* JSON-LD FAQPage. 정적 배열을 직렬화한 문자열이라 사용자 입력이 없다. */}
      <script type="application/ld+json">{JSON.stringify(jsonLd)}</script>

      <nav
        aria-label="현재 위치"
        className="mb-4 text-[13px] leading-5 text-muted-foreground"
      >
        <Link
          href="/"
          className={`inline-block hover:text-foreground max-md:-mx-4 max-md:-my-3 max-md:px-4 max-md:py-3 ${FOCUS_CLASS}`}
        >
          홈
        </Link>
        <span className="mx-1.5" aria-hidden="true">
          ›
        </span>
        <span className="text-foreground">자주 묻는 질문</span>
      </nav>

      <PageHeading
        title="자주 묻는 질문"
        description="PickTrip 이용 중 자주 나오는 질문을 모았습니다. 찾는 답이 없으면 서비스 문의하기를 이용해주세요."
      />

      <div className="mt-8 grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_348px]">
        <FaqAccordion />
        <FaqSidebar />
      </div>
    </main>
  );
}
