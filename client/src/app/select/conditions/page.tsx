import type { Metadata } from "next";

import { PAGE_CLASS } from "@/components/PageHeading";

import { TravelDateForm } from "./_components/TravelDateForm";

export const metadata: Metadata = {
  title: "여행 조건 설정",
  robots: { index: false },
};

interface ConditionsPageProps {
  searchParams: Promise<{ regions?: string }>;
}

export default async function ConditionsPage({
  searchParams,
}: ConditionsPageProps) {
  const { regions = "" } = await searchParams;

  return (
    <main className={PAGE_CLASS}>
      <TravelDateForm regions={regions} />
    </main>
  );
}
