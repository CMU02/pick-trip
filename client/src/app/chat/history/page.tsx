import type { Metadata } from "next";

import { KakaoMapsPreload } from "@/components/layout/KakaoMapsPreload";

import { HistoryClient } from "./_components/HistoryClient";

// 브라우저에 저장된 개인 대화 목록이라 검색 결과에 노출될 이유가 없다.
export const metadata: Metadata = {
  title: "지난 대화",
  robots: { index: false },
};

export default function HistoryPage() {
  return (
    <>
      <KakaoMapsPreload />
      <HistoryClient />
    </>
  );
}
