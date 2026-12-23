import { describe, expect, it } from "vitest";

import { regionNames } from "@/lib/regions";

import { buildFaqJsonLd, FAQS } from "./faqs";

describe("FAQ 지역 문구", () => {
  it("지원 지역 이름을 지역 목록에서 읽고 JSON-LD에도 같은 글을 싣는다", () => {
    const faq = FAQS.find((item) => item.id === "other-regions");
    const names = regionNames("·");

    expect(faq?.question).toBe(`${names} 외 다른 곳도 추가되나요?`);
    expect(faq?.answer[0]).toContain(`지금은 ${names}에 집중하고 있습니다.`);
    expect(buildFaqJsonLd().mainEntity).toContainEqual(
      expect.objectContaining({ name: faq?.question }),
    );
  });
});
