import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useBasketStore } from "@/stores/basketStore";
import type { BasketItem } from "@/types/basket";

const { nav, auth } = vi.hoisted(() => ({
  nav: { pathname: "/dashboard" },
  auth: { status: "authenticated" },
}));
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ ...auth }) }));

import { BottomTabBar } from "./BottomTabBar";

const basketItem: BasketItem = {
  content: {
    id: "c1",
    name: "쌍계사",
    region: "HADONG",
    imageUrl: null,
    address: "경남 하동군",
  },
  addedAt: 1,
  priority: null,
  desiredStayMinutes: null,
};

beforeEach(() => {
  nav.pathname = "/dashboard";
  auth.status = "authenticated";
  useBasketStore.setState({ items: [basketItem], hydrated: true });
});

describe("BottomTabBar", () => {
  it("탭이 정해진 순서와 주소로 있다", () => {
    render(<BottomTabBar />);

    const bar = screen.getByRole("navigation", { name: "하단 메뉴" });
    expect(
      within(bar)
        .getAllByRole("link")
        .map((a) => a.getAttribute("href")),
    ).toEqual([
      "/dashboard",
      "/explore",
      "/chat/history",
      "/basket",
      "/mypage",
    ]);
  });

  it.each([
    ["/dashboard/for-you", "홈"],
    ["/chat", "홈"],
    ["/contents/123", "탐색"],
    ["/chat/history", "대화"],
    ["/basket", "바구니 담은 곳 1곳"],
    ["/mypage", "내 정보"],
    ["/itineraries", "내 정보"],
    ["/itineraries/abc", "내 정보"],
    ["/collection", "내 정보"],
    ["/favorites", "내 정보"],
  ])("%s에서는 %s만 현재 위치로 표시한다", (pathname, name) => {
    nav.pathname = pathname;
    render(<BottomTabBar />);

    expect(screen.getByRole("link", { current: "page" })).toBe(
      screen.getByRole("link", { name }),
    );
  });

  it("로그인이 확인되기 전에는 담은 수를 보이지 않는다", () => {
    auth.status = "loading";
    render(<BottomTabBar />);

    expect(screen.getByRole("link", { name: "바구니" })).toBeInTheDocument();
  });
});
