import { existsSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { OPEN_GRAPH } from "@/lib/openGraph";

import Home, { metadata } from "./page";

// 섹션은 각자의 테스트가 본다.
vi.mock("./_components/Cover", () => ({ Cover: () => null }));
vi.mock("./_components/DayStory", () => ({ DayStory: () => null }));
vi.mock("./_components/WeekFilm", () => ({ WeekFilm: () => null }));
vi.mock("./_components/PlaceFacts", () => ({ PlaceFacts: () => null }));
vi.mock("./_components/ClosingCta", () => ({ ClosingCta: () => null }));
vi.mock("./_components/LoginGuide", () => ({ LoginGuide: () => null }));

describe("랜딩의 구조화 데이터", () => {
  const doc = new DOMParser().parseFromString(
    renderToStaticMarkup(<Home />),
    "text/html",
  );
  const data = JSON.parse(
    doc.querySelector('script[type="application/ld+json"]')?.textContent ?? "",
  );
  const [organization, website] = data["@graph"];

  it("Organization과 WebSite를 @id로 잇는다", () => {
    expect(organization).toMatchObject({
      "@type": "Organization",
      "@id": "https://www.pick-trip.app/#organization",
      name: "PickTrip",
      url: "https://www.pick-trip.app/",
      email: "support@pick-trip.app",
    });
    expect(website).toMatchObject({
      "@type": "WebSite",
      name: "PickTrip",
      url: "https://www.pick-trip.app/",
      publisher: { "@id": organization["@id"] },
    });
  });

  it("로고는 public에 있는 파일을 가리킨다", () => {
    const { pathname } = new URL(organization.logo);
    expect(existsSync(`${process.cwd()}/public${pathname}`)).toBe(true);
  });
});

describe("첫 화면 메타데이터", () => {
  // "./"는 ISR로 다시 만들 때 "/index"로 풀린다.
  it('og:url을 "/"로 고정하고, 나머지 openGraph는 루트 layout 값을 잇는다', () => {
    expect(metadata.openGraph).toEqual({ ...OPEN_GRAPH, url: "/" });
    expect(metadata.openGraph).toMatchObject({
      type: "website",
      siteName: "PickTrip",
      locale: "ko_KR",
      images: [{ url: "/og-image.png" }],
    });
    // 비워 둬야 페이지의 title/description을 물려받는다.
    expect(metadata.openGraph).not.toHaveProperty("title");
    expect(metadata.openGraph).not.toHaveProperty("description");
  });
});
