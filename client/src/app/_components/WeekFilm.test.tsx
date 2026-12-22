import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockGetContents = vi.fn();
vi.mock("@/services/contentService", () => ({
  getContents: (params: unknown) => mockGetContents(params),
}));

import type { Content } from "@/types/content";
import { REGION_LABELS } from "@/types/region";

import { weekRegion } from "../_lib/weekPicks";
import { WeekFilm } from "./WeekFilm";

const NOW = new Date("2026-12-22T12:00:00+09:00");

const makeContent = (id: string, imageUrl: string | null): Content => ({
  id,
  name: `콘텐츠 ${id}`,
  region: "HADONG",
  category: "CULTURE",
  imageUrl,
  address: "경상남도 하동군 화개면 탑리",
  summary: "요약",
  indoor: false,
});

describe("WeekFilm", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    mockGetContents.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("이번 주 지역의 장소를 상세 화면 링크로 보여 준다", async () => {
    mockGetContents.mockResolvedValue({
      contents: [
        makeContent("101", "https://tong.visitkorea.or.kr/a.jpg"),
        makeContent("102", null),
      ],
      total: 2,
    });

    render(await WeekFilm());

    const region = weekRegion(NOW);
    expect(mockGetContents).toHaveBeenCalledWith(
      expect.objectContaining({ regions: [region], nights: 0 }),
    );
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent(
      `${REGION_LABELS[region]}부터 가 볼까요`,
    );
    expect(screen.getByRole("link", { name: /콘텐츠 101/ })).toHaveAttribute(
      "href",
      "/contents/101",
    );
    expect(screen.getByText("콘텐츠 101")).toBeInTheDocument();
    expect(screen.queryByText("콘텐츠 102")).not.toBeInTheDocument();
  });

  it("목록을 받지 못하면 아무것도 그리지 않는다", async () => {
    mockGetContents.mockRejectedValue(new Error("network"));

    await expect(WeekFilm()).resolves.toBeNull();
  });

  it("사진 있는 곳이 하나도 없으면 아무것도 그리지 않는다", async () => {
    mockGetContents.mockResolvedValue({
      contents: [makeContent("101", null)],
      total: 1,
    });

    await expect(WeekFilm()).resolves.toBeNull();
  });
});
