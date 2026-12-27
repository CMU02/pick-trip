import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { SidebarProvider, useSidebar } from "@/components/ui/sidebar";
import { useBasketStore } from "@/stores/basketStore";
import { useDamiStore } from "@/stores/damiStore";
import { dismissNotice, useNoticeStore } from "@/stores/noticeStore";
import type { BasketItem } from "@/types/basket";

const { nav, auth } = vi.hoisted(() => ({
  nav: { pathname: "/dashboard", push: vi.fn(), replace: vi.fn() },
  auth: {
    status: "authenticated",
    user: { nickname: "김여행" } as { nickname: string } | null,
    logout: vi.fn(),
  },
}));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({ push: nav.push, replace: nav.replace }),
}));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ ...auth }) }));

import { AppSidebar } from "./AppSidebar";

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

const renderSidebar = ({ isCollapsed = false } = {}) =>
  render(
    <SidebarProvider isCollapsed={isCollapsed} onCollapsedChange={vi.fn()}>
      <AppSidebar />
    </SidebarProvider>,
  );

const startChat = () =>
  useDamiStore.getState().say({ mood: "happy", text: "안녕", actions: [] });

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  nav.pathname = "/dashboard";
  auth.status = "authenticated";
  auth.user = { nickname: "김여행" };
  useDamiStore.setState(useDamiStore.getInitialState(), true);
  useBasketStore.setState({ items: [basketItem], hydrated: true });
  dismissNotice();
});

describe("AppSidebar 메뉴", () => {
  it("주요 메뉴가 정해진 순서와 주소로 있다", () => {
    renderSidebar();

    const menu = screen.getByRole("navigation", { name: "주요 메뉴" });
    expect(
      [...menu.querySelectorAll("a")].map((a) => a.getAttribute("href")),
    ).toEqual([
      "/dashboard",
      "/explore",
      "/chat/history",
      "/basket",
      "/collection",
      "/itineraries",
    ]);
    const kept = screen.getByRole("list", { name: "모아 둔 것" });
    expect(
      within(kept)
        .getAllByRole("link")
        .map((a) => a.textContent?.trim()),
    ).toEqual(["모아보기", "저장한 일정"]);
    expect(screen.getByRole("link", { name: "PickTrip 홈" })).toHaveAttribute(
      "href",
      "/dashboard",
    );
    expect(screen.queryByText("알림")).not.toBeInTheDocument();
  });

  it.each([
    ["/dashboard", "홈"],
    ["/dashboard/for-you", "홈"],
    ["/chat", "홈"],
    ["/chat/history", "대화"],
    ["/explore", "탐색"],
    ["/contents/123", "탐색"],
    ["/regions/hadong", "탐색"],
    ["/collection", "모아보기"],
    ["/favorites", "모아보기"],
    ["/basket", "바구니 담은 곳 1곳"],
    ["/itineraries", "저장한 일정"],
    ["/mypage", "내 정보 김여행"],
  ])("%s에서는 %s만 현재 위치로 표시한다", (pathname, name) => {
    nav.pathname = pathname;
    renderSidebar();

    expect(screen.getByRole("link", { current: "page" })).toBe(
      screen.getByRole("link", { name }),
    );
  });

  it.each(["/itinerary", "/select/conditions", "/faq"])(
    "%s에서는 현재 위치 표시가 없다",
    (pathname) => {
      nav.pathname = pathname;
      renderSidebar();

      expect(
        screen.queryByRole("link", { current: "page" }),
      ).not.toBeInTheDocument();
    },
  );
});

describe("AppSidebar 회원 정보", () => {
  it("로그인이 확인되기 전에는 바구니 개수와 닉네임을 보이지 않는다", () => {
    auth.status = "loading";
    auth.user = null;
    renderSidebar();

    expect(screen.getByRole("link", { name: "바구니" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "내 정보" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "로그아웃" })).toBeDisabled();
  });
});

describe("AppSidebar 동작", () => {
  it.each(["/dashboard", "/chat"])(
    "%s에서 새 대화를 누르면 대화를 비우고 채팅으로 간다",
    async (pathname) => {
      nav.pathname = pathname;
      startChat();
      renderSidebar();

      await userEvent.click(screen.getByRole("button", { name: "새 대화" }));

      expect(useDamiStore.getState().messages).toEqual([]);
      expect(nav.push).toHaveBeenCalledExactlyOnceWith("/chat");
    },
  );

  it("답을 기다리는 중에 새 대화를 누르면 옮기지 않고 까닭을 알린다", async () => {
    startChat();
    useDamiStore.setState({ pending: true, awaitingReply: true });
    renderSidebar();

    await userEvent.click(screen.getByRole("button", { name: "새 대화" }));

    expect(nav.push).not.toHaveBeenCalled();
    expect(useDamiStore.getState().messages).toHaveLength(1);
    expect(useNoticeStore.getState().notice?.text).toBe(
      "답을 기다리는 중이에요. 답이 오면 새로 시작할 수 있어요.",
    );
  });

  it("로그아웃이 끝나면 랜딩으로 간다", async () => {
    let finish = () => {};
    auth.logout.mockReturnValue(
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
    );
    renderSidebar();

    await userEvent.click(screen.getByRole("button", { name: "로그아웃" }));
    expect(nav.replace).not.toHaveBeenCalled();
    finish();

    await vi.waitFor(() =>
      expect(nav.replace).toHaveBeenCalledExactlyOnceWith("/"),
    );
  });
});

describe("AppSidebar 도움말", () => {
  it("접히면 이름을 유지하고 도움말로도 보여 준다", async () => {
    renderSidebar({ isCollapsed: true });

    await userEvent.hover(screen.getByRole("link", { name: "탐색" }));

    expect(await screen.findByRole("tooltip")).toHaveTextContent("탐색");
  });

  it("펼쳐져 있으면 도움말을 띄우지 않는다", async () => {
    renderSidebar();

    await userEvent.tab();
    await userEvent.tab();

    expect(screen.getByRole("button", { name: "사이드바 접기" })).toHaveFocus();
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });
});

function Outside() {
  useSidebar();
  return null;
}

it("useSidebar를 SidebarProvider 밖에서 쓰면 에러를 던진다", () => {
  vi.spyOn(console, "error").mockImplementation(() => {});

  expect(() => render(<Outside />)).toThrow("SidebarProvider 안에서만");
});
