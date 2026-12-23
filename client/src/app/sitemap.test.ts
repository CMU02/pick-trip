import { beforeEach, describe, expect, it, vi } from "vitest";

import { getStaticRegionContents } from "@/lib/regionContents";
import type { Content } from "@/types/content";
import type { Region } from "@/types/region";

import sitemap from "./sitemap";

vi.mock("@/lib/regionContents", () => ({ getStaticRegionContents: vi.fn() }));

const SITE = "https://www.pick-trip.app";

const STATIC_URLS = [
  `${SITE}/`,
  `${SITE}/account-deletion`,
  `${SITE}/chat`,
  `${SITE}/explore`,
  `${SITE}/faq`,
  `${SITE}/privacy`,
  `${SITE}/terms`,
];

const makeContents = (region: Region, count: number): Content[] =>
  Array.from({ length: count }, (_, i) => ({
    id: `${region}-${i + 1}`,
    name: `콘텐츠 ${i + 1}`,
    region,
    imageUrl: null,
    address: "",
  }));

const COUNTS: Record<Region, number> = { HADONG: 25, YEONGJU: 1, YECHEON: 0 };

const urlsOf = async () => (await sitemap()).map(({ url }) => url);

describe("sitemap", () => {
  beforeEach(() => {
    vi.mocked(getStaticRegionContents).mockImplementation(async (region) =>
      makeContents(region, COUNTS[region]),
    );
  });

  it("공개 라우트, 지역 페이지의 모든 장, 모든 상세를 담는다", async () => {
    expect(await urlsOf()).toEqual([
      ...STATIC_URLS,
      `${SITE}/regions/hadong`,
      `${SITE}/regions/hadong/page/2`,
      `${SITE}/regions/yeongju`,
      `${SITE}/regions/yecheon`,
      ...makeContents("HADONG", 25).map(({ id }) => `${SITE}/contents/${id}`),
      `${SITE}/contents/YEONGJU-1`,
    ]);
  });

  it("다시 만들다 실패하면 던져서 앞서 만든 사이트맵을 남긴다", async () => {
    vi.mocked(getStaticRegionContents).mockRejectedValue(
      new Error("network down"),
    );

    await expect(sitemap()).rejects.toThrow("network down");
  });

  it("빌드 중에 불러오지 못한 지역은 첫 장만 담고 나머지는 그대로 낸다", async () => {
    vi.mocked(getStaticRegionContents).mockImplementation(async (region) =>
      region === "HADONG" ? null : makeContents(region, COUNTS[region]),
    );

    expect(await urlsOf()).toEqual([
      ...STATIC_URLS,
      `${SITE}/regions/hadong`,
      `${SITE}/regions/yeongju`,
      `${SITE}/regions/yecheon`,
      `${SITE}/contents/YEONGJU-1`,
    ]);
  });

  it("같은 콘텐츠가 두 지역에 있어도 주소는 한 번만 담는다", async () => {
    vi.mocked(getStaticRegionContents).mockResolvedValue(
      makeContents("HADONG", 1),
    );

    const urls = await urlsOf();

    expect(new Set(urls).size).toBe(urls.length);
  });

  it("조건 없는 목록과 인증·개인화 라우트는 담지 않는다", async () => {
    const urls = await urlsOf();

    for (const path of [
      "/contents",
      "/dashboard",
      "/favorites",
      "/itineraries",
      "/mypage",
    ]) {
      expect(urls).not.toContain(`${SITE}${path}`);
    }
  });
});
