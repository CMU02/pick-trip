import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import AccountDeletionPage from "@/app/account-deletion/page";
import { FaqSidebar } from "@/app/faq/_components/FaqSidebar";
import { FAQS } from "@/app/faq/_lib/faqs";
import PrivacyPage from "@/app/privacy/page";
import { Footer } from "@/components/layout/Footer";
import { MemberFooter } from "@/components/layout/MemberFooter";

import { buildSiteJsonLd } from "./jsonLd";

const EMAIL_PATTERN = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+/g;

const SURFACES: [string, () => string][] = [
  ["푸터", () => renderToStaticMarkup(<Footer />)],
  ["회원 푸터", () => renderToStaticMarkup(<MemberFooter />)],
  ["계정 삭제 안내", () => renderToStaticMarkup(<AccountDeletionPage />)],
  ["FAQ 옆 안내", () => renderToStaticMarkup(<FaqSidebar />)],
  ["FAQ 본문", () => JSON.stringify(FAQS)],
  ["구조화 데이터", () => JSON.stringify(buildSiteJsonLd())],
];

describe("문의 이메일", () => {
  it.each(SURFACES)("%s: support@pick-trip.app만 보여준다", (_, read) => {
    const text = read();
    const emails = new Set(text.match(EMAIL_PATTERN));

    expect([...emails]).toEqual(["support@pick-trip.app"]);
    expect(text).not.toContain("naver.com");
  });

  // 방침 10조: 변경은 시행 7일 전부터 알린다. 2027년 1월 4일이 되면 9조의 주소를 바꾸고
  // 이 테스트 대신 위 목록에 개인정보처리방침을 넣는다.
  it("개인정보처리방침: 본문보다 먼저 새 주소와 시행일을 알린다", () => {
    const text = renderToStaticMarkup(<PrivacyPage />);
    const notice = text.indexOf("변경 안내");

    expect(notice).toBeGreaterThan(-1);
    expect(notice).toBeLessThan(text.indexOf("1. 수집하는 개인정보 항목"));
    expect(text).toContain(
      "2027년 1월 4일부터 개인정보 보호책임자의 문의 이메일이 support@pick-trip.app으로 바뀝니다.",
    );
  });
});
