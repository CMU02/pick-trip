import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";

import { useBasketStore } from "@/stores/basketStore";
import { useDamiStore } from "@/stores/damiStore";
import type { Content } from "@/types/content";

import { ExploreCard } from "./ExploreCard";

const stub: Content = {
  id: "1",
  name: "쌍계사",
  region: "HADONG",
  category: "CULTURE",
  imageUrl: null,
  address: "경남 하동군 화개면",
  summary: "천년 고찰, 봄이면 벚꽃이 만발한다",
  indoor: false,
};

describe("ExploreCard", () => {
  beforeEach(() => {
    localStorage.clear();
    useBasketStore.setState({ items: [], hydrated: true });
    useDamiStore.setState({ hydrated: true });
  });

  it("이름과 종류, 읍·면을 보여 준다", () => {
    render(<ExploreCard content={stub} hasRegion={false} />);

    expect(
      screen.getByRole("heading", { level: 3, name: "쌍계사" }),
    ).toBeInTheDocument();
    expect(screen.getByText("문화 · 화개면")).toBeInTheDocument();
  });

  it("여러 지역이 섞이면 지역 이름도 보여 준다", () => {
    render(<ExploreCard content={stub} hasRegion={true} />);

    expect(screen.getByText("문화 · 하동 화개면")).toBeInTheDocument();
  });

  it("카드가 쿼리 없는 상세 주소로 링크한다", () => {
    render(<ExploreCard content={stub} hasRegion={false} />);

    expect(screen.getByRole("link", { name: /쌍계사/ })).toHaveAttribute(
      "href",
      "/contents/1",
    );
  });

  it("담기를 누르면 바구니에 담기고, 다시 누르면 빠진다", async () => {
    render(<ExploreCard content={stub} hasRegion={false} />);

    await userEvent.click(screen.getByRole("button", { name: "담기" }));
    expect(useBasketStore.getState().items).toHaveLength(1);

    await userEvent.click(screen.getByRole("button", { name: "담았어요" }));
    expect(useBasketStore.getState().items).toHaveLength(0);
  });

  it("찜 버튼은 두지 않는다", () => {
    render(<ExploreCard content={stub} hasRegion={false} />);

    expect(
      screen.queryByRole("button", { name: "찜하기" }),
    ).not.toBeInTheDocument();
  });

  it("카드마다 같은 숫자가 되는 지역 방문자 수는 보여 주지 않는다", () => {
    render(
      <ExploreCard
        hasRegion={false}
        content={{
          ...stub,
          visitorStats: {
            totalVisitors: 608_859,
            dailyAverageVisitors: 19_640,
            period: "2026-07~2026-08",
            source: "한국관광공사 지역별 방문자수",
            baseDate: "2026-08-31",
            approximate: true,
          },
        }}
      />,
    );

    expect(screen.queryByText(/지역 방문자/)).not.toBeInTheDocument();
  });
});
