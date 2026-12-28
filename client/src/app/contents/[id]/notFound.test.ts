import { createElement, isValidElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { KakaoMapsPreload } from "@/components/layout/KakaoMapsPreload";
import { ApiError } from "@/lib/errors";
import { getRegionContents } from "@/lib/regionContents";
import { getContentById } from "@/services/contentService";
import type { Content, ContentDetail } from "@/types/content";

import PlaceNotFound, { metadata as notFoundMetadata } from "./not-found";
import ContentDetailPage, { generateMetadata } from "./page";

vi.mock("@/services/contentService", () => ({ getContentById: vi.fn() }));
vi.mock("@/lib/regionContents", () => ({ getRegionContents: vi.fn() }));
// 화면 자체는 ContentDetailView.test.tsx에서 본다. 여기서는 서버가 넘긴 것만 그린다.
vi.mock("./_components/ContentDetailView", () => ({
  ContentDetailView: ({ moreContents }: { moreContents?: ReactNode }) =>
    createElement("main", null, moreContents),
}));

const props = (id: string) => ({
  params: Promise.resolve({ id }),
});

describe("콘텐츠 상세의 조회 실패", () => {
  beforeEach(() => {
    vi.mocked(getRegionContents).mockReset();
  });

  it("없는 콘텐츠면 본문과 메타데이터 모두 404로 끝난다", async () => {
    vi.mocked(getContentById).mockRejectedValue(
      new ApiError(404, "콘텐츠를 찾을 수 없습니다.", "CONTENT_NOT_FOUND"),
    );

    const notFound = { digest: "NEXT_HTTP_ERROR_FALLBACK;404" };
    await expect(generateMetadata(props("1"))).rejects.toMatchObject(notFound);
    await expect(ContentDetailPage(props("1"))).rejects.toMatchObject(notFound);
    expect(getRegionContents).not.toHaveBeenCalled();
  });

  it("일시적인 오류는 없는 콘텐츠로 처리하지 않는다", async () => {
    vi.mocked(getContentById).mockRejectedValue(
      new ApiError(502, "제공자 오류", "CONTENT_PROVIDER_FAILED"),
    );

    await expect(ContentDetailPage(props("2"))).resolves.toBeTruthy();
  });

  it("상세 실패는 색인하지 않는다", async () => {
    vi.mocked(getContentById).mockRejectedValue(new ApiError(503, "실패"));

    await expect(generateMetadata(props("2"))).resolves.toMatchObject({
      title: "여행 콘텐츠",
      robots: { index: false },
    });
  });

  it("없는 장소의 화면은 기존 404에 지도 자리만 없앤 것이다", () => {
    const html = renderToStaticMarkup(createElement(PlaceNotFound));

    expect(html).toContain("찾는 페이지가 없어요");
    expect(html).toContain('data-slot="no-map"');
    expect(notFoundMetadata).toEqual({ title: "페이지를 찾을 수 없어요" });
  });
});

const content = (id: string): Content => ({
  id,
  name: `콘텐츠 ${id}`,
  region: "HADONG",
  imageUrl: null,
  address: "",
});

const detail: ContentDetail = {
  ...content("3"),
  category: "FOOD",
  imageUrls: [],
  operatingHours: null,
  closedDay: null,
  parking: null,
  eventPeriod: null,
  stayDuration: null,
  reservationRequired: null,
  dataSource: null,
  latitude: 0,
  longitude: 0,
};

async function renderPage() {
  const element = await ContentDetailPage({
    params: Promise.resolve({ id: "3" }),
  });
  return new DOMParser().parseFromString(
    renderToStaticMarkup(element),
    "text/html",
  );
}

const hrefs = (doc: Document) =>
  [...doc.querySelectorAll("a")].map((a) => a.getAttribute("href"));

describe("콘텐츠 상세를 열 때의 스크롤", () => {
  it("<head>로 올라가는 지도 태그를 맨 앞에 두지 않는다", async () => {
    vi.mocked(getRegionContents).mockResolvedValue([]);
    // 맨 앞이면 Next가 새 화면의 시작을 찾지 못해 맨 위로 올리지 않는다.
    vi.mocked(getContentById).mockResolvedValue({
      ...detail,
      latitude: 35.1,
      longitude: 127.7,
    });
    const { children } = (await ContentDetailPage(props("3"))).props as {
      children: ReactNode[];
    };
    const kinds = children
      .filter(isValidElement)
      .map((child) => child.type as unknown);

    expect(kinds.at(-1)).toBe(KakaoMapsPreload);
    expect(kinds[0]).not.toBe(KakaoMapsPreload);
  });
});

describe("콘텐츠 상세의 서버 HTML", () => {
  beforeEach(() => {
    vi.mocked(getContentById).mockResolvedValue(detail);
    vi.mocked(getRegionContents).mockReset();
  });

  it("같은 지역의 다른 콘텐츠와 그 지역의 탐색 링크를 담는다", async () => {
    vi.mocked(getRegionContents).mockResolvedValue(
      ["1", "2", "3", "4"].map(content),
    );

    const doc = await renderPage();

    expect(getRegionContents).toHaveBeenCalledWith("HADONG");
    expect(doc.querySelector("h2")?.textContent).toBe("하동에서 더 둘러보기");
    expect(hrefs(doc)).toEqual([
      "/contents/4",
      "/contents/1",
      "/contents/2",
      "/explore?region=HADONG",
    ]);
  });

  it("목록 조회가 실패하거나 비면 섹션만 뺀다", async () => {
    vi.mocked(getRegionContents).mockRejectedValueOnce(new Error("실패"));
    expect((await renderPage()).querySelector("section")).toBeNull();

    vi.mocked(getRegionContents).mockResolvedValueOnce([]);
    expect((await renderPage()).querySelector("section")).toBeNull();
  });

  it("좌표가 없으면 NoMap을 함께 그리고, 있으면 두지 않는다", async () => {
    vi.mocked(getRegionContents).mockResolvedValue([]);
    const noMap = '[data-slot="no-map"]';

    expect((await renderPage()).querySelector(noMap)).not.toBeNull();

    vi.mocked(getContentById).mockResolvedValue({
      ...detail,
      latitude: 35.1,
      longitude: 127.7,
    });
    expect((await renderPage()).querySelector(noMap)).toBeNull();
  });

  it("탐색, 지역, 이름 순서의 BreadcrumbList를 담는다", async () => {
    vi.mocked(getRegionContents).mockResolvedValue([]);

    const doc = await renderPage();
    const [attraction, breadcrumb] = [
      ...doc.querySelectorAll('script[type="application/ld+json"]'),
    ].map((script) => JSON.parse(script.textContent ?? ""));

    expect(attraction["@type"]).toBe("FoodEstablishment");
    expect(breadcrumb["@type"]).toBe("BreadcrumbList");
    expect(
      breadcrumb.itemListElement.map(
        ({ name, item }: { name: string; item: string }) => [name, item],
      ),
    ).toEqual([
      ["탐색", "https://www.pick-trip.app/explore"],
      ["하동", "https://www.pick-trip.app/regions/hadong"],
      ["콘텐츠 3", "https://www.pick-trip.app/contents/3"],
    ]);
  });
});

// 상세 API는 우리 지역이 아닌 관광지 번호도 받아 주고, 그때는 지역을 비워 보낸다.
describe("다루지 않는 지역의 콘텐츠", () => {
  it("지역 없이도 상세와 제목을 만든다", async () => {
    vi.mocked(getRegionContents).mockReset();
    vi.mocked(getContentById).mockResolvedValue({
      ...detail,
      name: "경복궁",
      region: null as unknown as ContentDetail["region"],
    });

    const metadata = await generateMetadata(props("4"));
    const html = renderToStaticMarkup(await ContentDetailPage(props("4")));

    expect(metadata.title).toBe("경복궁 · 여행 콘텐츠");
    expect(`${metadata.description}${html}`).not.toMatch(/undefined|null/);
    expect(getRegionContents).not.toHaveBeenCalled();
  });
});
