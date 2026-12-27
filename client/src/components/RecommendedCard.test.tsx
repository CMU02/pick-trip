import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Content } from "@/types/content";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/dashboard",
}));
vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ status: "authenticated" }),
}));

// useFavorites는 서버 상태(React Query)라 전역 스토어로 직접 시드할 수 없다.
// 테스트 안에서는 React state로 동작하는 가벼운 대역으로 대체해 add/remove
// 클릭이 실제로 items를 바꾸고 재렌더되게 한다.
let mockFavoriteItems: Content[] = [];
vi.mock("@/hooks/useFavorites", () => ({
  useFavorites: () => {
    const [items, setItems] = useState<Content[]>(mockFavoriteItems);
    return {
      items,
      add: (content: Content) =>
        setItems((prev) =>
          prev.some((c) => c.id === content.id) ? prev : [...prev, content],
        ),
      remove: (contentId: string) =>
        setItems((prev) => prev.filter((c) => c.id !== contentId)),
      isFavorited: (contentId: string) => items.some((c) => c.id === contentId),
      isFavoritePending: () => false,
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
      isAdding: false,
      isRemoving: false,
    };
  },
}));

import { useBasketStore } from "@/stores/basketStore";
import { useDamiStore } from "@/stores/damiStore";

import { RecommendedCard } from "./RecommendedCard";

const stub: Content = {
  id: "1",
  name: "쌍계사",
  region: "HADONG",
  category: "CULTURE",
  imageUrl: null,
  address: "경남 하동군",
  summary: "천년 고찰",
  indoor: false,
};

describe("RecommendedCard", () => {
  beforeEach(() => {
    localStorage.clear();
    useBasketStore.setState({ items: [], hydrated: true });
    useDamiStore.setState({ hydrated: true });
    mockFavoriteItems = [];
  });

  it("이름과 종류, 지역과 읍·면을 보여 준다", () => {
    render(
      <RecommendedCard
        content={{ ...stub, address: "경상남도 하동군 화개면 탑리" }}
      />,
    );

    expect(
      screen.getByRole("heading", { level: 3, name: "쌍계사" }),
    ).toBeInTheDocument();
    expect(screen.getByText("문화 · 하동 화개면")).toBeInTheDocument();
  });

  it("한 지역만 볼 때는 읍·면만, 읍·면을 모르면 지역 이름을 보여 준다", () => {
    const { rerender } = render(
      <RecommendedCard
        content={{ ...stub, address: "경상남도 하동군 화개면 탑리" }}
        hasRegion={false}
      />,
    );
    expect(screen.getByText("문화 · 화개면")).toBeInTheDocument();

    rerender(<RecommendedCard content={stub} hasRegion={false} />);
    expect(screen.getByText("문화 · 하동")).toBeInTheDocument();
  });

  it("종류를 모르면 위치만 보여 준다", () => {
    render(<RecommendedCard content={{ ...stub, category: undefined }} />);

    expect(screen.getByText("하동")).toBeInTheDocument();
  });

  it("담기 버튼 클릭 시 바구니에 담기고 담았어요로 바뀐다", async () => {
    render(<RecommendedCard content={stub} />);

    await userEvent.click(screen.getByRole("button", { name: "담기" }));

    expect(
      screen.getByRole("button", { name: "담았어요" }),
    ).toBeInTheDocument();
    expect(useBasketStore.getState().items).toHaveLength(1);
  });

  it("찜 아이콘 클릭 시 찜 목록에 추가되고 다시 누르면 해제된다", async () => {
    render(<RecommendedCard content={stub} />);

    const heart = screen.getByRole("button", { name: "찜하기" });
    expect(heart).toHaveAttribute("aria-pressed", "false");

    await userEvent.click(heart);
    expect(heart).toHaveAccessibleName("찜하기");
    expect(heart).toHaveAttribute("aria-pressed", "true");

    await userEvent.click(heart);
    expect(heart).toHaveAccessibleName("찜하기");
    expect(heart).toHaveAttribute("aria-pressed", "false");
  });

  it("detailHref가 없으면 상세 페이지로 이동하는 링크가 없다", () => {
    render(<RecommendedCard content={stub} />);

    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("detailHref가 있으면 해당 경로로 이동하는 링크를 렌더한다", () => {
    render(
      <RecommendedCard content={stub} detailHref={`/contents/${stub.id}`} />,
    );

    expect(screen.getByRole("link", { name: /쌍계사/ })).toHaveAttribute(
      "href",
      "/contents/1",
    );
  });

  it("링크를 카드 전체로 넓히고 담기와 찜은 그 위에 둔다", () => {
    render(<RecommendedCard content={stub} detailHref="/contents/1" />);

    const link = screen.getByRole("link");
    expect(link).toHaveClass("after:absolute", "after:inset-0");
    const add = screen.getByRole("button", { name: "담기" });
    expect(link).not.toContainElement(add);
    expect(add.closest(".relative.z-1")).not.toBeNull();
  });

  it("카드마다 같은 숫자가 되는 지역 방문자 수는 보여 주지 않는다", () => {
    render(
      <RecommendedCard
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
