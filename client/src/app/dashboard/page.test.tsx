import { render, screen } from "@testing-library/react";
import { PHASE_PRODUCTION_BUILD } from "next/constants";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockGetContents = vi.fn();
vi.mock("@/services/contentService", () => ({
  getContents: (params: unknown) => mockGetContents(params),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));
vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ status: "authenticated" }),
}));

import { weekPage, weekRegion } from "@/lib/weekPicks";

import DashboardLoading from "./loading";
import DashboardPage, { metadata, revalidate } from "./page";

// 한국 시간으로는 이미 다음 날인 새벽이다.
const NOW = new Date("2026-12-22T02:00:00+09:00");

const CONTENT = {
  id: "101",
  name: "가탄마을",
  region: "HADONG",
  category: "CULTURE",
  imageUrl: "/x.jpg",
  address: "경상남도 하동군",
};

describe("DashboardPage", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    mockGetContents.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("이번 주 지역의 장소를 한국 날짜로 받아 보여 준다", async () => {
    mockGetContents.mockResolvedValue({ contents: [CONTENT], total: 1 });

    render(await DashboardPage());

    expect(mockGetContents).toHaveBeenCalledWith(
      expect.objectContaining({
        regions: [weekRegion(NOW)],
        startDate: "2026-12-22",
      }),
    );
    expect(
      screen.getByRole("link", { name: "가탄마을 상세 보기" }),
    ).toHaveAttribute("href", "/contents/101");
  });

  it("이번 주 묶음에 소개할 곳이 없으면 첫 묶음에서 다시 고른다", async () => {
    // 지역이 한 바퀴 돌 때마다 다음 묶음으로 넘어가므로, 0이 아닌 주를 찾는다.
    while (weekPage(new Date()) === 0) {
      vi.setSystemTime(Date.now() + 7 * 24 * 60 * 60 * 1000);
    }
    mockGetContents
      .mockResolvedValueOnce({
        contents: [{ ...CONTENT, imageUrl: null }],
        total: 1,
      })
      .mockResolvedValueOnce({ contents: [CONTENT], total: 1 });

    render(await DashboardPage());

    expect(mockGetContents).toHaveBeenCalledTimes(2);
    expect(mockGetContents).toHaveBeenLastCalledWith(
      expect.objectContaining({ page: 0 }),
    );
    expect(screen.getByRole("heading", { name: "가탄마을" })).toBeVisible();
  });

  it("추천을 받지 못하면 던져 앞서 만든 화면을 지킨다", async () => {
    mockGetContents.mockRejectedValue(new Error("network"));

    await expect(DashboardPage()).rejects.toThrow("network");
  });

  it.each(["preview", undefined])(
    "운영이 아닌 빌드(%s)에서는 받지 못해도 추천 없이 만든다",
    async (env) => {
      vi.stubEnv("NEXT_PHASE", PHASE_PRODUCTION_BUILD);
      vi.stubEnv("VERCEL_ENV", env);
      mockGetContents.mockRejectedValue(new Error("network"));

      const page = DashboardPage();
      await vi.advanceTimersByTimeAsync(60_000);
      render(await page);

      expect(
        screen.queryByRole("region", { name: "이번 주 가볼 만한 곳" }),
      ).not.toBeInTheDocument();
      expect(
        screen.getByRole("region", { name: "어디로 갈까요?" }),
      ).toBeInTheDocument();
    },
  );

  it("운영 빌드에서는 받지 못하면 던져 배포를 멈춘다", async () => {
    vi.stubEnv("NEXT_PHASE", PHASE_PRODUCTION_BUILD);
    vi.stubEnv("VERCEL_ENV", "production");
    mockGetContents.mockRejectedValue(new Error("network"));

    const result = expect(DashboardPage()).rejects.toThrow("network");
    await vi.advanceTimersByTimeAsync(60_000);
    await result;
  });

  it("검색에 노출하지 않고 한 시간마다 다시 만든다", () => {
    expect(metadata).toMatchObject({ title: "홈", robots: { index: false } });
    expect(revalidate).toBe(3600);
  });
});

describe("DashboardLoading", () => {
  it("보조 기술에 감춘 자리표시를 그린다", () => {
    const { container } = render(<DashboardLoading />);

    expect(container.querySelector(".member-only")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
  });
});
