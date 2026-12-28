import type { Metadata } from "next";

import { SavedTripsClient } from "./_components/SavedTripsClient";

// 회원 개인의 목록이라 검색 결과에 노출될 이유가 없다.
export const metadata: Metadata = {
  title: "저장한 일정",
  robots: { index: false },
};

// 휴대폰의 목록에는 지도가 없어 SDK를 미리 받지 않는다(KakaoMapsPreload). 본문의 폭은
// 옆에 지도가 있는지에 따라 달라 화면 틀이 정한다.
export default function ItinerariesPage() {
  return (
    <main className="flex flex-1 flex-col">
      <SavedTripsClient />
    </main>
  );
}
