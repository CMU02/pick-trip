import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockReplace = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mockReplace }),
}));

const mockUseAuth = vi.fn();
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => mockUseAuth() }));

const mockUseBasket = vi.fn();
vi.mock("@/hooks/useBasket", () => ({ useBasket: () => mockUseBasket() }));

const mockUseFavorites = vi.fn();
vi.mock("@/hooks/useFavorites", () => ({
  useFavorites: () => mockUseFavorites(),
}));

const mockUseRecentViews = vi.fn();
vi.mock("@/hooks/useRecentViews", () => ({
  useRecentViews: () => mockUseRecentViews(),
}));

const mockUseSaved = vi.fn();
vi.mock("@/hooks/useItineraries", () => ({
  useItineraries: () => mockUseSaved(),
}));

import type { Content } from "@/types/content";
import type { ItinerarySummary } from "@/types/itinerary";

import { CollectionClient } from "./CollectionClient";

const content = (id: string, extra: Partial<Content> = {}): Content => ({
  id,
  name: `장소${id}`,
  region: "HADONG",
  category: "NATURE",
  imageUrl: null,
  address: "경남 하동군",
  ...extra,
});

const many = (count: number, prefix: string) =>
  Array.from({ length: count }, (_, i) => content(`${prefix}${i}`));

const itinerary = (
  id: string,
  extra: Partial<ItinerarySummary> = {},
): ItinerarySummary => ({
  itineraryId: id,
  title: `일정${id}`,
  region: "YEONGJU",
  travelDate: "2026-12-24",
  duration: 1,
  lastModifiedAt: "2026-12-01T00:00:00Z",
  ...extra,
});

const refetch = vi.fn();
const refetchSaved = vi.fn();

function setData({
  basket = [] as Content[],
  favorites = [] as Content[],
  recent = [] as Content[],
  saved = [] as ItinerarySummary[],
  savedStatus = "ready",
  isSavedFetching = false,
  isLoading = false,
  isError = false,
  hydrated = true,
  recentHydrated = true,
} = {}) {
  mockUseBasket.mockReturnValue({
    items: basket.map((c) => ({ content: c })),
    hydrated,
  });
  mockUseFavorites.mockReturnValue({
    items: favorites,
    isLoading,
    isError,
    refetch,
  });
  mockUseRecentViews.mockReturnValue({
    hydrated: recentHydrated,
    items: recent.map((c) => ({ content: c, viewedAt: 1 })),
  });
  mockUseSaved.mockReturnValue({
    items: saved,
    status: savedStatus,
    isFetching: isSavedFetching,
    refetch: refetchSaved,
  });
}

const section = (name: string) => within(screen.getByRole("region", { name }));

describe("CollectionClient", () => {
  beforeEach(() => {
    mockUseAuth.mockReturnValue({ status: "authenticated" });
    setData();
  });

  it("비로그인이면 옮기지 않고 로그인 안내만 보여 준다", () => {
    mockUseAuth.mockReturnValue({ status: "unauthenticated" });
    setData({ basket: many(1, "b") });

    render(<CollectionClient />);

    expect(screen.queryByText("장소b0")).not.toBeInTheDocument();
    expect(
      screen.getByText("로그인하면 모아보기를 쓸 수 있어요"),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "로그인하기" })).toHaveAttribute(
      "href",
      "/login?next=/collection",
    );
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("세션 확인 중이거나 저장소를 읽기 전이면 회원 전용 자리표시만 그린다", () => {
    mockUseAuth.mockReturnValue({ status: "loading" });
    setData({ basket: many(1, "b") });
    const { container, rerender } = render(<CollectionClient />);

    expect(container.firstChild).toHaveClass("member-only");
    expect(container.firstChild).toHaveAttribute("aria-hidden", "true");
    expect(screen.queryByText("장소b0")).not.toBeInTheDocument();
    expect(screen.queryByText(/로그인하면/)).not.toBeInTheDocument();
    expect(mockReplace).not.toHaveBeenCalled();

    mockUseAuth.mockReturnValue({ status: "authenticated" });
    setData({ hydrated: false });
    rerender(<CollectionClient />);
    expect(container.firstChild).toHaveClass("member-only");
  });

  it("최근 본 곳을 읽기 전에도 빈 안내를 비치지 않는다", () => {
    mockUseAuth.mockReturnValue({ status: "loading" });
    setData({ basket: many(1, "b") });
    const { container, rerender } = render(<CollectionClient />);

    expect(container.firstChild).toHaveClass("member-only");
    expect(container.firstChild).toHaveAttribute("aria-hidden", "true");
    expect(screen.queryByText("장소b0")).not.toBeInTheDocument();
    expect(mockReplace).not.toHaveBeenCalled();

    mockUseAuth.mockReturnValue({ status: "authenticated" });
    setData({ recentHydrated: false });
    rerender(<CollectionClient />);
    expect(container.firstChild).toHaveClass("member-only");
  });

  it("네 묶음이 모두 비면 안내 하나만 보여 준다", () => {
    render(<CollectionClient />);

    expect(screen.getByText("아직 모은 곳이 없어요")).toBeInTheDocument();
    expect(screen.queryByRole("region")).not.toBeInTheDocument();
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "담이에게 추천받기" }),
    ).toHaveAttribute("href", "/chat");
    expect(screen.getByRole("link", { name: "직접 둘러보기" })).toHaveAttribute(
      "href",
      "/explore",
    );
  });

  it("묶음마다 개수와 모두 보기를 두고 장소는 6개, 최근 본 곳은 10개까지 보여 준다", () => {
    setData({
      basket: many(7, "b"),
      favorites: many(8, "f"),
      recent: many(11, "r"),
      saved: Array.from({ length: 7 }, (_, i) => itinerary(String(i))),
    });

    render(<CollectionClient />);

    expect(section("담은 곳").getAllByRole("listitem")).toHaveLength(6);
    expect(section("찜한 곳").getAllByRole("listitem")).toHaveLength(6);
    expect(section("최근 본 곳").getAllByRole("listitem")).toHaveLength(10);
    expect(section("저장한 일정").getAllByRole("listitem")).toHaveLength(6);
    for (const [name, href] of [
      ["담은 곳 모두 보기", "/basket"],
      ["찜한 곳 모두 보기", "/favorites"],
      ["저장한 일정 모두 보기", "/itineraries"],
    ]) {
      expect(screen.getByRole("link", { name })).toHaveAttribute("href", href);
    }
    expect(
      screen.queryByRole("link", { name: "최근 본 곳 모두 보기" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "담은 곳 7" })).toHaveAttribute(
      "href",
      "#basket",
    );
    expect(screen.getByRole("link", { name: /장소b0/ })).toHaveAttribute(
      "href",
      "/contents/b0",
    );
  });

  it("저장한 일정은 날짜, 지역, 기간을 보여 주고 그 일정으로 보낸다", () => {
    setData({
      saved: [
        itinerary("1"),
        itinerary("2", { duration: 0, travelDate: null }),
      ],
      recent: [content("x", { category: undefined })],
    });

    render(<CollectionClient />);

    const [first, second] = section("저장한 일정").getAllByRole("link", {
      name: /일정\d/,
    });
    expect(first).toHaveTextContent("12월 24일2026년 목요일");
    expect(first).toHaveTextContent("영주 · 1박 2일");
    expect(first).toHaveAttribute("href", "/itineraries/1");
    expect(second).toHaveAttribute("href", "/itineraries/2");
    expect(second).toHaveTextContent("날짜 미정");
    expect(second).toHaveTextContent("당일치기");
    expect(section("최근 본 곳").getByText("하동")).toBeInTheDocument();
  });

  it("빈 묶음에는 채우는 방법을 안내한다", () => {
    setData({ recent: many(1, "r") });

    render(<CollectionClient />);

    expect(screen.getByText("아직 담은 곳이 없어요")).toBeInTheDocument();
    expect(screen.getByText("아직 찜한 곳이 없어요")).toBeInTheDocument();
    expect(screen.getByText("아직 저장한 일정이 없어요")).toBeInTheDocument();
    expect(
      section("저장한 일정").getByRole("link", { name: "담이와 일정 만들기" }),
    ).toHaveAttribute("href", "/chat");
  });

  it("최근 본 곳만 비어도 안내한다", () => {
    setData({ basket: many(1, "b") });

    render(<CollectionClient />);

    expect(screen.getByText("아직 본 곳이 없어요")).toBeInTheDocument();
  });

  it("찜 목록을 불러오는 중이면 그 묶음에만 자리표시를 둔다", () => {
    setData({ isLoading: true });

    render(<CollectionClient />);

    expect(section("찜한 곳").getByRole("status")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /^찜한 곳\s*$/ }),
    ).toBeInTheDocument();
    expect(screen.getByText("아직 담은 곳이 없어요")).toBeInTheDocument();
  });

  it("찜 목록을 못 불러오면 그 묶음에서 다시 시도한다", async () => {
    setData({ isError: true });

    render(<CollectionClient />);
    await userEvent.click(screen.getByRole("button", { name: "다시 시도" }));

    expect(section("찜한 곳").getByRole("alert")).toHaveTextContent(
      "찜한 곳을 불러오지 못했어요",
    );
    expect(refetch).toHaveBeenCalled();
  });

  it("다시 시도한 버튼이 사라지면 초점을 그 묶음의 제목으로 옮긴다", async () => {
    setData({ isError: true });
    const { rerender } = render(<CollectionClient />);
    await userEvent.click(screen.getByRole("button", { name: "다시 시도" }));

    setData({ isLoading: true });
    rerender(<CollectionClient />);

    expect(screen.getByRole("heading", { name: "찜한 곳" })).toHaveFocus();
  });

  it("저장한 일정을 불러오는 중이면 자리표시를 두고 개수를 쓰지 않는다", () => {
    setData({ savedStatus: "loading" });

    render(<CollectionClient />);

    expect(section("저장한 일정").getByRole("status")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /^저장한 일정\s*$/ }),
    ).toBeInTheDocument();
    expect(screen.queryByText("아직 모은 곳이 없어요")).not.toBeInTheDocument();
    expect(
      screen.queryByText("아직 저장한 일정이 없어요"),
    ).not.toBeInTheDocument();
  });

  it("저장한 일정을 못 불러오면 모두 비었다고 하지 않고 다시 시도한다", async () => {
    setData({ savedStatus: "error" });

    render(<CollectionClient />);

    expect(screen.queryByText("아직 모은 곳이 없어요")).not.toBeInTheDocument();
    expect(section("저장한 일정").getByRole("alert")).toHaveTextContent(
      "저장한 일정을 불러오지 못했어요",
    );
    expect(
      screen.getByRole("link", { name: /^저장한 일정\s*$/ }),
    ).toBeInTheDocument();
    await userEvent.click(
      section("저장한 일정").getByRole("button", { name: "다시 시도" }),
    );
    expect(refetchSaved).toHaveBeenCalledTimes(1);
  });
});
