import type { Metadata } from "next";

import { PAGE_CLASS } from "@/components/PageHeading";
import { getStaticFirstContents } from "@/lib/firstContents";
import { koreanDate } from "@/lib/weekPicks";
import { REGIONS } from "@/types/region";

import { ForYouClient } from "./_components/ForYouClient";

// 로그인한 사용자 개인화 화면이라 검색 결과에 노출될 이유가 없다.
export const metadata: Metadata = {
  robots: { index: false },
};

// 날짜와 첫 목록이 배포할 때의 내용으로 굳지 않게 한 시간마다 다시 만든다.
export const revalidate = 3600;

export default async function ForYouPage() {
  const startDate = koreanDate(new Date());
  const queryParams = { regions: [...REGIONS], startDate, nights: 0 };

  const { contents, total, error } = await getStaticFirstContents(queryParams);

  if (error) {
    return (
      <main className={PAGE_CLASS}>
        <p role="alert" className="py-16 text-center text-sm text-destructive">
          {error}
        </p>
      </main>
    );
  }

  return (
    <main className={PAGE_CLASS}>
      <ForYouClient
        initialContents={contents}
        initialTotal={total}
        queryParams={queryParams}
      />
    </main>
  );
}
