import { existsSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import Home from "./page";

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
