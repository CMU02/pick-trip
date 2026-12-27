import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { RouterContext } from "next/dist/shared/lib/router-context.shared-runtime";
import type { NextRouter } from "next/router";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockUsePathname = vi.fn(() => "/contents");
const mockPush = vi.fn();
vi.mock("next/navigation", () => ({
  usePathname: () => mockUsePathname(),
  useRouter: () => ({ push: mockPush }),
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

  it("로그인을 누르면 고른 여행 조건까지 next에 담는다", async () => {
    mockUseAuth.mockReturnValue({ status: "unauthenticated" });
    window.history.replaceState(null, "", "/contents?regions=YEONGJU&nights=1");

    // 테스트의 next/link는 라우터가 있어야 onNavigate를 부른다.
    const router = { prefetch: vi.fn(async () => {}) } as unknown as NextRouter;
    render(
      <RouterContext.Provider value={router}>
        <Header />
      </RouterContext.Provider>,
    );
    await userEvent.click(screen.getByRole("link", { name: "로그인" }));

    expect(mockPush).toHaveBeenCalledExactlyOnceWith(
      `/login?next=${encodeURIComponent("/contents?regions=YEONGJU&nights=1")}`,
    );
    window.history.replaceState(null, "", "/");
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

  it.each([
    ["/explore", "탐색"],
    ["/contents/1", "탐색"],
    ["/regions/hadong", "탐색"],
    ["/basket", "바구니"],
    ["/select/conditions", "바구니"],
    ["/itinerary", "바구니"],
  ])("%s 화면에서는 %s 메뉴만 현재 위치로 표시한다", (pathname, active) => {
    mockUsePathname.mockReturnValue(pathname);
    mockUseAuth.mockReturnValue({ status: "unauthenticated" });

    render(<Header />);

    const current = screen
      .getAllByRole("link")
      .filter((link) => link.getAttribute("aria-current") === "page");
    expect(current).toHaveLength(1);
    expect(current[0]).toHaveTextContent(active);
  });

  it("/exploredetail처럼 이름만 비슷한 주소는 탐색으로 보지 않는다", () => {
    mockUsePathname.mockReturnValue("/exploredetail");
    mockUseAuth.mockReturnValue({ status: "unauthenticated" });

    render(<Header />);

    expect(screen.getByRole("link", { name: "탐색" })).not.toHaveAttribute(
      "aria-current",
    );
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

    it("탐색·바구니(담은 개수)와 홈으로 돌아오는 로그인 링크를 보여준다", () => {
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
  });

  it('서버가 첫 화면을 "/index"로 그려도 브라우저가 랜딩 모양으로 이어받는다', async () => {
    mockUseAuth.mockReturnValue({ status: "loading" });
    mockUsePathname.mockReturnValue("/index");
    const container = document.createElement("div");
    container.innerHTML = renderToString(<Header />);
    document.body.append(container);
    const consoleError = vi.spyOn(console, "error");

    mockUsePathname.mockReturnValue("/");
    const root = await act(async () => hydrateRoot(container, <Header />));

    const header = screen.getByRole("banner");
    expect(header).not.toHaveClass("sticky");
    expect(header.firstElementChild).toHaveClass("max-w-[1264px]");
    expect(consoleError).not.toHaveBeenCalled();
    consoleError.mockRestore();
    await act(async () => root.unmount());
    container.remove();
  });

  it.each(["/basket", "/itinerary"])(
    "%s에서는 지도가 있어도 다른 화면처럼 위에 붙고 폭이 같다",
    (pathname) => {
      mockUsePathname.mockReturnValue(pathname);
      mockUseAuth.mockReturnValue({ status: "unauthenticated" });

      render(<Header />);

      const header = screen.getByRole("banner");
      expect(header).toHaveClass("sticky");
      expect(header.firstElementChild).toHaveClass("max-w-[1104px]");
    },
  );

  it.each([
    ["/chat", "/login?next=%2Fchat"],
    ["/chat/history", "/login?next=%2Fchat%2Fhistory"],
  ])(
    "%s에서는 화면 폭을 다 쓰고, 로그인하면 보던 화면으로 돌아온다",
    (pathname, loginHref) => {
      mockUsePathname.mockReturnValue(pathname);
      mockUseAuth.mockReturnValue({ status: "unauthenticated" });

      render(<Header />);

      const header = screen.getByRole("banner");
      expect(header).not.toHaveClass("sticky");
      expect(header.firstElementChild).not.toHaveClass("max-w-[1104px]");
      expect(screen.getByRole("link", { name: "탐색" })).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "로그인" })).toHaveAttribute(
        "href",
        loginHref,
      );
    },
  );
});
