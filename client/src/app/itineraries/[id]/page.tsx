import type { Metadata } from "next";

import { KakaoMapsPreload } from "@/components/layout/KakaoMapsPreload";

import { TripClient } from "./_components/TripClient";

// 회원만 여는 개인 일정이라 검색 결과에 노출될 이유가 없다.
export const metadata: Metadata = {
  title: "저장한 일정",
  robots: { index: false },
};

interface TripPageProps {
  params: Promise<{ id: string }>;
}

export default async function TripPage({ params }: TripPageProps) {
  const { id } = await params;
  return (
    <main className="@container flex flex-1 flex-col">
      <KakaoMapsPreload />
      <TripClient id={id} />
    </main>
  );
}
