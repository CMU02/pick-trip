import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/firstContents", () => ({
  getFirstContents: async () => ({ contents: [], total: 0, error: null }),
}));
vi.mock("../_components/ContentGrid", () => ({
  ContentGrid: ({ conditionLine }: { conditionLine: string }) => (
    <p>{conditionLine}</p>
  ),
}));

import ContentsPage from "./page";

async function renderPage(regions: string) {
  const searchParams = Promise.resolve({
    regions,
    startDate: "2027-01-09",
    nights: "1",
  });
  render(await ContentsPage({ searchParams }));
}

describe("ContentsPage", () => {
  it("고른 지역과 날짜, 기간을 한 줄로 요약한다", async () => {
    await renderPage("HADONG,YEONGJU");

    expect(screen.getByText(/^하동, 영주 · 2027년 1월 9일/)).toHaveTextContent(
      /1박 2일$/,
    );
  });

  it("아는 지역이 하나도 없으면 전체 지역으로 적는다", async () => {
    await renderPage("NOPE");

    expect(screen.getByText(/^전체 지역 · 2027년/)).toBeInTheDocument();
  });
});
