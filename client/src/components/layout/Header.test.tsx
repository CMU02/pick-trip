import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockUsePathname = vi.fn(() => "/contents");
vi.mock("next/navigation", () => ({
  usePathname: () => mockUsePathname(),
}));

const mockUseAuth = vi.fn();
vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => mockUseAuth(),
}));

import { useBasketStore } from "@/stores/basketStore";
import type { BasketItem } from "@/types/basket";

import { Header } from "./Header";

const makeBasketItem = (id: string): BasketItem => ({
  content: {
    id,
    name: `콘텐츠 ${id}`,
    region: "HADONG",
    category: "CULTURE",
    imageUrl: null,
    address: "경남 하동군",
    summary: "요약",
    indoor: false,
  },
  addedAt: Date.now(),
  priority: null,
  desiredStayMinutes: null,
});

describe("Header", () => {
  beforeEach(() => {
    mockUsePathname.mockReturnValue("/contents");
    // 바구니는 전역 스토어라 테스트 간 상태가 누수되므로 초기화한다.
    useBasketStore.setState({ items: [], hydrated: true });
  });

  it("로딩 상태에서는 로그인 링크를 보여주지 않는다", () => {
    mockUseAuth.mockReturnValue({ status: "loading" });

    render(<Header />);

    expect(
      screen.queryByRole("link", { name: "로그인" }),
    ).not.toBeInTheDocument();
  });

  it("비로그인 상태에서는 현재 경로를 next로 담은 로그인 링크를 보여준다", () => {
    mockUseAuth.mockReturnValue({ status: "unauthenticated" });

    render(<Header />);

    const loginLink = screen.getByRole("link", { name: "로그인" });
    expect(loginLink).toHaveAttribute(
      "href",
      `/login?next=${encodeURIComponent("/contents")}`,
    );
  });

  it.each(["/explore", "/select/conditions", "/itinerary"])(
    "%s 경로에서는 로그인 후 콘텐츠 탐색/AI일정 흐름 대신 대시보드로 보내도록 next를 고정한다",
    (pathname) => {
      mockUsePathname.mockReturnValue(pathname);
      mockUseAuth.mockReturnValue({ status: "unauthenticated" });

      render(<Header />);

      const loginLink = screen.getByRole("link", { name: "로그인" });
      expect(loginLink).toHaveAttribute(
        "href",
        `/login?next=${encodeURIComponent("/dashboard")}`,
      );
    },
  );

  it("/exploredetail처럼 콘텐츠 탐색과 무관한 경로는 대시보드로 고정하지 않는다", () => {
    mockUsePathname.mockReturnValue("/exploredetail");
    mockUseAuth.mockReturnValue({ status: "unauthenticated" });

    render(<Header />);

    const loginLink = screen.getByRole("link", { name: "로그인" });
    expect(loginLink).toHaveAttribute(
      "href",
      `/login?next=${encodeURIComponent("/exploredetail")}`,
    );
  });

  it("홈/콘텐츠 탐색/AI일정 네비게이션 링크를 올바른 href로 보여준다", () => {
    mockUseAuth.mockReturnValue({ status: "unauthenticated" });

    render(<Header />);

    expect(screen.getByRole("link", { name: "홈" })).toHaveAttribute(
      "href",
      "/",
    );
    expect(screen.getByRole("link", { name: "콘텐츠 탐색" })).toHaveAttribute(
      "href",
      "/explore",
    );
    expect(screen.getByRole("link", { name: "AI일정" })).toHaveAttribute(
      "href",
      "/select/conditions?regions=HADONG,YEONGJU,YECHEON",
    );
  });

  it("현재 경로와 일치하는 nav 항목만 활성 상태로 표시한다", () => {
    mockUsePathname.mockReturnValue("/select/conditions");
    mockUseAuth.mockReturnValue({ status: "unauthenticated" });

    render(<Header />);

    expect(screen.getByRole("link", { name: "AI일정" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("link", { name: "홈" })).not.toHaveAttribute(
      "aria-current",
    );
    expect(
      screen.getByRole("link", { name: "콘텐츠 탐색" }),
    ).not.toHaveAttribute("aria-current");
  });

  it("/exploredetail 경로에서는 콘텐츠 탐색(/explore) 링크를 활성화하지 않는다", () => {
    mockUsePathname.mockReturnValue("/exploredetail");
    mockUseAuth.mockReturnValue({ status: "unauthenticated" });

    render(<Header />);

    expect(
      screen.getByRole("link", { name: "콘텐츠 탐색" }),
    ).not.toHaveAttribute("aria-current");
  });

  describe('랜딩("/")', () => {
    const setAuth = (status: "loading" | "unauthenticated") =>
      mockUseAuth.mockReturnValue({ status });

    beforeEach(() => {
      mockUsePathname.mockReturnValue("/");
      useBasketStore.setState({
        items: [makeBasketItem("1"), makeBasketItem("2")],
        hydrated: true,
      });
    });

    it("탐색·바구니(담은 개수)와 홈으로 돌아오는 로그인 링크를 보여주고 AI일정은 없다", () => {
      setAuth("unauthenticated");

      render(<Header />);

      expect(screen.getByRole("link", { name: "탐색" })).toHaveAttribute(
        "href",
        "/explore",
      );
      const basket = screen.getByRole("link", { name: /바구니/ });
      expect(basket).toHaveAttribute("href", "/basket");
      expect(basket).toHaveTextContent("2");
      expect(screen.getByRole("link", { name: "로그인" })).toHaveAttribute(
        "href",
        `/login?next=${encodeURIComponent("/dashboard")}`,
      );
      expect(
        screen.queryByRole("link", { name: "AI일정" }),
      ).not.toBeInTheDocument();
    });

    it("바구니가 비어 있으면 개수 0을 보여준다", () => {
      useBasketStore.setState({ items: [], hydrated: true });
      setAuth("unauthenticated");

      render(<Header />);

      expect(screen.getByRole("link", { name: /바구니/ })).toHaveTextContent(
        "0",
      );
    });

    it("세션을 확인하는 중이면 로그인 링크를 보여주지 않는다", () => {
      setAuth("loading");

      render(<Header />);

      expect(
        screen.queryByRole("link", { name: "로그인" }),
      ).not.toBeInTheDocument();
    });

    it("랜딩이 아닌 화면에서는 기존 메뉴를 그대로 보여준다", () => {
      mockUsePathname.mockReturnValue("/contents");
      setAuth("unauthenticated");

      render(<Header />);

      for (const name of ["홈", "콘텐츠 탐색", "AI일정"]) {
        expect(screen.getByRole("link", { name })).toBeInTheDocument();
      }
      expect(
        screen.queryByRole("link", { name: "탐색" }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole("link", { name: /바구니/ }),
      ).not.toBeInTheDocument();
    });
  });

  it("담이 채팅에서는 랜딩과 같은 짧은 메뉴를 보여 주고, 로그인하면 대화로 돌아온다", () => {
    mockUsePathname.mockReturnValue("/chat");
    mockUseAuth.mockReturnValue({ status: "unauthenticated" });

    render(<Header />);

    expect(screen.getByRole("link", { name: "탐색" })).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "AI일정" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "로그인" })).toHaveAttribute(
      "href",
      "/login?next=%2Fchat",
    );
  });
});
