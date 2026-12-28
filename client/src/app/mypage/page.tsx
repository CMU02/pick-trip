import type { Metadata } from "next";

import { PAGE_CLASS } from "@/components/PageHeading";

import { MyPageClient } from "./_components/MyPageClient";

// 로그인한 사용자 계정 화면이라 검색 결과에 노출될 이유가 없다.
export const metadata: Metadata = {
  title: "내 정보",
  robots: { index: false },
};

export default function MyPagePage() {
  return (
    <main className={PAGE_CLASS}>
      <MyPageClient />
    </main>
  );
}
