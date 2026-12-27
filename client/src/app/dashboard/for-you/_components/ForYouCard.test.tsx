import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/dashboard/for-you",
}));
vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ status: "authenticated" }),
}));
vi.mock("@/hooks/useFavorites", () => ({
  useFavorites: () => ({
    items: [],
    add: vi.fn(),
    remove: vi.fn(),
    isFavorited: () => false,
    isFavoritePending: () => false,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
    isAdding: false,
    isRemoving: false,
  }),
}));

import { useBasketStore } from "@/stores/basketStore";
import { useDamiStore } from "@/stores/damiStore";
import type { Content } from "@/types/content";

import { ForYouCard } from "./ForYouCard";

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

describe("ForYouCard", () => {
  beforeEach(() => {
    localStorage.clear();
    useBasketStore.setState({ items: [], hydrated: true });
    useDamiStore.setState({ hydrated: true });
  });

  it("이름과 종류, 지역과 읍·면을 보여 준다", () => {
    render(<ForYouCard content={stub} hasRegion={true} />);

    expect(screen.getByText("쌍계사")).toBeInTheDocument();
    expect(screen.getByText("문화 · 하동 화개면")).toBeInTheDocument();
  });

  it("카드 본문이 상세 페이지 링크를 포함한다", () => {
    render(<ForYouCard content={stub} hasRegion={true} />);

    expect(screen.getByRole("link", { name: /쌍계사/ })).toHaveAttribute(
      "href",
      "/contents/1",
    );
  });

  it("카드 본문 링크가 박스 전체를 덮는 stretched link다", () => {
    render(<ForYouCard content={stub} hasRegion={true} />);

    const link = screen.getByRole("link", { name: /쌍계사/ });
    expect(link).toHaveClass("after:absolute", "after:inset-0");
  });

  it("찜과 담기 버튼을 렌더한다", () => {
    render(<ForYouCard content={stub} hasRegion={true} />);

    expect(screen.getByRole("button", { name: "찜하기" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "담기" })).toBeInTheDocument();
  });

  it("담기 버튼 클릭 시 바구니에 담긴다", async () => {
    render(<ForYouCard content={stub} hasRegion={true} />);

    await userEvent.click(screen.getByRole("button", { name: "담기" }));

    expect(useBasketStore.getState().items).toHaveLength(1);
  });

  it("카드마다 같은 숫자가 되는 지역 방문자 수는 보여 주지 않는다", () => {
    render(
      <ForYouCard
        hasRegion={true}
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
