import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { toExploreHref } from "@/lib/exploreHref";

export const metadata: Metadata = {
  robots: { index: false },
};

interface ForYouPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

// 추천 목록은 탐색으로 합쳤다. 예전에 저장해 둔 주소를 잇는다. dashboard 폴더에 두면
// 그 loading.tsx가 먼저 나가 홈의 자리표시가 비치므로 라우트 그룹으로 떼어 둔다.
export default async function ForYouPage({ searchParams }: ForYouPageProps) {
  redirect(toExploreHref(await searchParams));
}
