import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { toExploreHref } from "@/lib/exploreHref";

export const metadata: Metadata = {
  title: "여행 콘텐츠 고르기",
  robots: { index: false, follow: true },
};

interface ContentsPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

// 목록은 탐색으로 합쳤다. 예전에 공유하거나 저장해 둔 주소를 잇는다.
export default async function ContentsPage({
  searchParams,
}: ContentsPageProps) {
  redirect(toExploreHref(await searchParams));
}
