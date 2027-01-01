import type { Metadata } from "next";

import { LegalDocument } from "@/components/layout/LegalDocument";
import { SITE_URL } from "@/lib/site";

import { getPrivacyDocument } from "./_lib/privacyPolicy";

export const metadata: Metadata = {
  title: "개인정보처리방침",
  description: "PickTrip이 이용자의 개인정보를 어떻게 수집하고 이용하는지 안내",
  alternates: { canonical: new URL("/privacy", SITE_URL).toString() },
};

// 시행 시각이 되면 다시 배포하지 않아도 바로 새 방침이 나와야 한다. revalidate는 기한이 지나도 첫 방문자에게
// 예전에 만든 화면을 주므로, 요청마다 그린다.
export const dynamic = "force-dynamic";

export default function PrivacyPage() {
  return (
    <LegalDocument
      title="개인정보처리방침"
      {...getPrivacyDocument(Date.now())}
    />
  );
}
