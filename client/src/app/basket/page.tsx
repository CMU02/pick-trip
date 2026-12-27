import type { Metadata } from "next";

import { BasketPageClient } from "./_components/BasketPageClient";

export const metadata: Metadata = {
  title: "여행 바구니",
  robots: { index: false },
};

// 바구니는 전적으로 클라이언트(localStorage) 상태라 서버에서 할 일이 없다. 본문의 폭은
// 옆에 지도가 있는지에 따라 달라 화면 틀이 정한다.
export default function BasketPage() {
  return (
    <main className="@container flex flex-1 flex-col">
      <BasketPageClient />
    </main>
  );
}
