import type { Metadata } from "next";

import { PAGE_CLASS } from "@/components/PageHeading";

import { SavedItinerariesHeading } from "./_components/SavedItinerariesHeading";
import { SavedItinerariesList } from "./_components/SavedItinerariesList";

// 브라우저에 저장된 개인 일정 목록이라 검색 결과에 노출될 이유가 없다.
export const metadata: Metadata = {
  title: "저장한 일정",
  robots: { index: false },
};

export default function ItinerariesPage() {
  return (
    <main className={PAGE_CLASS}>
      <SavedItinerariesHeading />
      <div className="mt-8">
        <SavedItinerariesList />
      </div>
    </main>
  );
}
