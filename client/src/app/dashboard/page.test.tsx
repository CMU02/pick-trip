import { render, screen } from "@testing-library/react";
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

import { weekRegion } from "@/lib/weekPicks";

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

  it("목록을 받지 못해도 추천을 뺀 홈을 보여 준다", async () => {
    mockGetContents.mockRejectedValue(new Error("network"));

    render(await DashboardPage());

    expect(
      screen.queryByRole("region", { name: "이번 주 가볼 만한 곳" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("region", { name: "어디로 갈까요?" }),
    ).toBeInTheDocument();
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
