import type { Metadata } from "next";

import { getFirstContents } from "@/lib/firstContents";
import { REGIONS } from "@/types/region";

import { ForYouClient } from "./_components/ForYouClient";

// 로그인한 사용자 개인화 화면이라 검색 결과에 노출될 이유가 없다.
export const metadata: Metadata = {
  robots: { index: false },
};

export default async function ForYouPage() {
  const startDate = new Date().toISOString().split("T")[0];
  const queryParams = { regions: [...REGIONS], startDate, nights: 0 };

  const { contents, total, error } = await getFirstContents(queryParams);

  if (error) {
    return (
      <main className="mx-auto w-full max-w-7xl px-4 py-14">
        <p className="py-16 text-center text-sm text-destructive">{error}</p>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-14">
      <ForYouClient
        initialContents={contents}
        initialTotal={total}
        queryParams={queryParams}
      />
    </main>
  );
}
