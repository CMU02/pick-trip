import { existsSync } from "node:fs";
import path from "node:path";

import { render, screen, within } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getStaticRegionContents } from "@/lib/regionContents";
import { regionFromSlug } from "@/lib/regionPages";
import type { Content } from "@/types/content";
import { REGION_IMAGE_URLS, REGIONS, type Region } from "@/types/region";
import { REGION_INTROS } from "./_lib/regionIntros";
import FirstRegionPage, * as firstRoute from "./[region]/page";
import NextRegionPage, * as nextRoute from "./[region]/page/[page]/page";

vi.mock("@/lib/regionContents", () => ({ getStaticRegionContents: vi.fn() }));

const NOT_FOUND = { digest: "NEXT_HTTP_ERROR_FALLBACK;404" };
const FETCH_ERROR = "network down";

const makeContents = (count: number, region: Region = "HADONG"): Content[] =>
  Array.from({ length: count }, (_, i) => ({
    id: `c-${i + 1}`,
    name: `장소 ${i + 1}`,
    region,
    category: i % 5 === 0 ? "FOOD" : "NATURE",
    imageUrl: null,
    address: "경상남도 하동군 화개면 탑리",
  }));

const first = (region: string) => ({ params: Promise.resolve({ region }) });
const next = (region: string, page: string) => ({
  params: Promise.resolve({ region, page }),
});

const detailLinks = () =>
  screen
    .getAllByRole("link")
    .map((link) => link.getAttribute("href") ?? "")
    .filter((href) => href.startsWith("/contents/"));

beforeEach(() => {
  vi.mocked(getStaticRegionContents).mockResolvedValue(makeContents(50));
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("지역 소개 페이지의 주소", () => {
  it("모든 지역의 첫 장을 미리 만들고 다음 장은 요청 때 만든다", () => {
    const slugs = firstRoute.generateStaticParams().map(({ region }) => region);

    expect(slugs.map(regionFromSlug)).toEqual([...REGIONS]);
    expect(nextRoute.generateStaticParams()).toEqual([]);
    expect(firstRoute.revalidate).toBe(3600);
    expect(nextRoute.revalidate).toBe(3600);
  });

  it.each(["seoul", "HADONG", "Hadong"])(
    "%s은 본문과 메타데이터 모두 404로 끝난다",
    async (slug) => {
      await expect(FirstRegionPage(first(slug))).rejects.toMatchObject(
        NOT_FOUND,
      );
      await expect(
        firstRoute.generateMetadata(first(slug)),
      ).rejects.toMatchObject(NOT_FOUND);
      await expect(NextRegionPage(next(slug, "2"))).rejects.toMatchObject(
        NOT_FOUND,
      );
      expect(getStaticRegionContents).not.toHaveBeenCalled();
    },
  );

  it.each([
    "0",
    "1",
    "02",
    "-2",
    "2.0",
    "2e0",
    "abc",
    "%202",
    "4",
    "9".repeat(30),
  ])("50곳(3장)일 때 %s장은 404로 끝난다", async (page) => {
    await expect(NextRegionPage(next("hadong", page))).rejects.toMatchObject(
      NOT_FOUND,
    );
    await expect(
      nextRoute.generateMetadata(next("hadong", page)),
    ).rejects.toMatchObject(NOT_FOUND);
  });

  // 상위 폴더의 loading.tsx도 하위 라우트를 감싼다.
  it.each(["", "[region]", "[region]/page", "[region]/page/[page]"])(
    "없는 주소가 404로 응답하도록 regions/%s에 loading.tsx를 두지 않는다",
    (dir) => {
      expect(
        existsSync(path.join(import.meta.dirname, dir, "loading.tsx")),
      ).toBe(false);
    },
  );
});

describe("지역 소개 페이지의 메타데이터", () => {
  it("장마다 제목과 설명이 다르고 자기 주소를 canonical로 알린다", async () => {
    const pages = [
      await firstRoute.generateMetadata(first("hadong")),
      await nextRoute.generateMetadata(next("hadong", "2")),
      await nextRoute.generateMetadata(next("hadong", "3")),
    ];

    expect(pages.map(({ title }) => title)).toEqual([
      "하동 여행, 가 볼 만한 곳",
      "하동 여행, 가 볼 만한 곳 2쪽",
      "하동 여행, 가 볼 만한 곳 3쪽",
    ]);
    expect(new Set(pages.map(({ description }) => description)).size).toBe(3);
    expect(pages[1].description).toContain("2쪽");
    expect(pages.map(({ alternates }) => alternates?.canonical)).toEqual([
      "https://www.pick-trip.app/regions/hadong",
      "https://www.pick-trip.app/regions/hadong/page/2",
      "https://www.pick-trip.app/regions/hadong/page/3",
    ]);
  });

  it("지역마다 제목과 설명이 다르고 그 지역의 사진을 공유한다", async () => {
    const pages = await Promise.all(
      REGIONS.map((region) =>
        firstRoute.generateMetadata(first(region.toLowerCase())),
      ),
    );

    expect(new Set(pages.map(({ title }) => title)).size).toBe(REGIONS.length);
    expect(new Set(pages.map(({ description }) => description)).size).toBe(
      REGIONS.length,
    );
    expect(pages.map(({ openGraph }) => openGraph?.images)).toEqual(
      REGIONS.map((region) => [REGION_IMAGE_URLS[region]]),
    );
  });
});

describe("지역 소개 페이지의 화면", () => {
  it("한 장에 24곳씩 나누고 마지막 장에는 남은 곳만 싣는다", async () => {
    const { unmount } = render(await FirstRegionPage(first("hadong")));
    expect(detailLinks()).toHaveLength(24);
    expect(detailLinks()[0]).toBe("/contents/c-1");
    unmount();

    render(await NextRegionPage(next("hadong", "3")));
    expect(detailLinks()).toEqual(["/contents/c-49", "/contents/c-50"]);
  });

  it("모든 장으로 가는 링크를 두고 지금 장을 알린다", async () => {
    render(await NextRegionPage(next("hadong", "2")));

    const nav = screen.getByRole("navigation", { name: "목록 쪽 이동" });
    const links = within(nav).getAllByRole("link");

    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/regions/hadong",
      "/regions/hadong/page/2",
      "/regions/hadong/page/3",
    ]);
    expect(within(nav).getByRole("link", { current: "page" })).toBe(links[1]);
  });

  it("한 장뿐이면 장 번호를 두지 않는다", async () => {
    vi.mocked(getStaticRegionContents).mockResolvedValue(makeContents(24));
    render(await FirstRegionPage(first("hadong")));

    expect(
      screen.queryByRole("navigation", { name: "목록 쪽 이동" }),
    ).not.toBeInTheDocument();
  });

  it("콘텐츠가 없는 지역도 첫 장은 열린다", async () => {
    vi.mocked(getStaticRegionContents).mockResolvedValue([]);
    render(await FirstRegionPage(first("hadong")));

    expect(screen.getByText("아직 소개할 곳이 없어요.")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("전체와 분류별 개수를 보여 준다", async () => {
    render(await FirstRegionPage(first("hadong")));

    expect(screen.getByText("둘러볼 곳이 모두 50곳 있어요.")).toBeVisible();
    expect(screen.getAllByRole("term").map((el) => el.textContent)).toEqual([
      "음식",
      "자연",
    ]);
    expect(
      screen.getAllByRole("definition").map((el) => el.textContent),
    ).toEqual(["10", "40"]);
  });

  it("소개 글은 첫 장에만 둔다", async () => {
    const [paragraph] = REGION_INTROS.HADONG.paragraphs;
    const { unmount } = render(await FirstRegionPage(first("hadong")));
    expect(screen.getByText(paragraph)).toBeInTheDocument();
    unmount();

    render(await NextRegionPage(next("hadong", "2")));
    expect(screen.queryByText(paragraph)).not.toBeInTheDocument();
  });

  it("지도와 다른 지역으로 가는 링크가 있다", async () => {
    render(await FirstRegionPage(first("hadong")));

    expect(screen.getByRole("link", { name: "지도로 보기" })).toHaveAttribute(
      "href",
      "/explore?region=HADONG",
    );
    const others = screen.getByRole("region", { name: "다른 지역" });
    expect(
      within(others)
        .getAllByRole("link")
        .map((link) => link.getAttribute("href")),
    ).toEqual(["/regions/yeongju", "/regions/yecheon"]);
  });

  it.each([
    ["1", ["홈", "하동"], ["/", "/regions/hadong"]],
    [
      "2",
      ["홈", "하동", "2쪽"],
      ["/", "/regions/hadong", "/regions/hadong/page/2"],
    ],
  ])(
    "%s장: 현재 위치와 구조화 데이터의 내용이 같다",
    async (page, names, paths) => {
      const { container } = render(
        page === "1"
          ? await FirstRegionPage(first("hadong"))
          : await NextRegionPage(next("hadong", page)),
      );

      const items = within(
        screen.getByRole("navigation", { name: "현재 위치" }),
      ).getAllByRole("listitem");
      expect(
        items.map((item) => item.textContent?.replace("›", "").trim()),
      ).toEqual(names);

      const script = container.querySelector(
        'script[type="application/ld+json"]',
      );
      const { itemListElement } = JSON.parse(script?.textContent ?? "{}");
      expect(
        itemListElement.map((item: { name: string; item: string }) => [
          item.name,
          item.item,
        ]),
      ).toEqual(
        names.map((name, i) => [name, `https://www.pick-trip.app${paths[i]}`]),
      );
    },
  );

  it("스크립트 없이 읽는 HTML에 콘텐츠와 장 링크가 모두 있다", async () => {
    const html = renderToString(await FirstRegionPage(first("hadong")));

    for (const { id } of makeContents(24)) {
      expect(html).toContain(`href="/contents/${id}"`);
    }
    expect(html).toContain('href="/regions/hadong/page/3"');
    expect(html).toContain('href="/regions/yeongju"');
  });
});

describe("콘텐츠를 불러오지 못했을 때", () => {
  beforeEach(() => {
    vi.mocked(getStaticRegionContents).mockRejectedValue(
      new Error(FETCH_ERROR),
    );
  });

  it("실행 중이면 404가 아니라 오류로 끝나 앞서 만든 화면이 남는다", async () => {
    await expect(FirstRegionPage(first("hadong"))).rejects.toThrow(FETCH_ERROR);
    await expect(NextRegionPage(next("hadong", "2"))).rejects.toThrow(
      FETCH_ERROR,
    );
    await expect(
      nextRoute.generateMetadata(next("hadong", "2")),
    ).rejects.toThrow(FETCH_ERROR);
  });

  it("빌드 중이면 배포를 막지 않고 소개와 안내 문구로 만든다", async () => {
    vi.mocked(getStaticRegionContents).mockResolvedValue(null);

    await expect(
      firstRoute.generateMetadata(first("hadong")),
    ).resolves.toMatchObject({ title: "하동 여행, 가 볼 만한 곳" });
    render(await FirstRegionPage(first("hadong")));

    expect(screen.getByRole("alert")).toHaveTextContent(
      "목록을 불러오지 못했어요",
    );
    expect(
      screen.getByText(REGION_INTROS.HADONG.paragraphs[0]),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "영주" })).toBeInTheDocument();
  });
});
