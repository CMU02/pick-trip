import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockReplace = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mockReplace }),
  usePathname: () => "/favorites",
}));

const mockUseAuth = vi.fn();
vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => mockUseAuth(),
}));

const mockUseFavorites = vi.fn();
vi.mock("@/hooks/useFavorites", () => ({
  useFavorites: () => mockUseFavorites(),
}));

import { useBasketStore } from "@/stores/basketStore";
import type { Content } from "@/types/content";

import { FavoritesClient } from "./FavoritesClient";

const makeContent = (overrides: Partial<Content> = {}): Content => ({
  id: "1",
  name: "쌍계사",
  region: "HADONG",
  category: "CULTURE",
  imageUrl: null,
  address: "경남 하동군",
  summary: "천년 고찰",
  indoor: false,
  ...overrides,
});

const mockRefetch = vi.fn();

function baseFavorites() {
  return {
    items: [] as Content[],
    add: vi.fn(),
    remove: vi.fn(),
    isFavorited: () => false,
    isFavoritePending: () => false,
    isLoading: false,
    isError: false,
    refetch: mockRefetch,
    isAdding: false,
    isRemoving: false,
  };
}

function mockFavorites(
  overrides: Partial<ReturnType<typeof baseFavorites>> = {},
) {
  mockUseFavorites.mockReturnValue({ ...baseFavorites(), ...overrides });
}

describe("FavoritesClient", () => {
  beforeEach(() => {
    mockReplace.mockClear();
    mockRefetch.mockClear();
    localStorage.clear();
    useBasketStore.setState({ items: [], hydrated: true });
    mockFavorites();
  });

  it("비로그인이면 옮기지 않고 로그인 안내를 보여 준다", () => {
    mockUseAuth.mockReturnValue({ status: "unauthenticated", user: null });

    render(<FavoritesClient />);

    expect(
      screen.getByText("로그인하면 찜한 콘텐츠가 보여요"),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "로그인하기" })).toHaveAttribute(
      "href",
      "/login?next=/favorites",
    );
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("세션을 확인하는 동안에는 회원에게만 보이는 자리표시를 둔다", () => {
    mockUseAuth.mockReturnValue({ status: "loading", user: null });

    const { container } = render(<FavoritesClient />);

    expect(container.firstChild).toHaveClass("member-only");
    expect(screen.queryByText(/로그인하면/)).not.toBeInTheDocument();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("로딩 중이면 스켈레톤을 보여준다", () => {
    mockUseAuth.mockReturnValue({ status: "authenticated", user: null });
    mockFavorites({ isLoading: true });

    render(<FavoritesClient />);

    expect(screen.getByTestId("favorites-loading")).toBeInTheDocument();
    expect(
      screen.queryByText("아직 찜한 콘텐츠가 없어요"),
    ).not.toBeInTheDocument();
  });

  it("에러가 있으면 에러 메시지와 재시도 버튼을 보여준다", async () => {
    mockUseAuth.mockReturnValue({ status: "authenticated", user: null });
    mockFavorites({ isError: true });

    render(<FavoritesClient />);

    expect(
      screen.getByText("찜한 콘텐츠를 불러오지 못했어요"),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "다시 시도" }));
    expect(mockRefetch).toHaveBeenCalled();
  });

  it("찜한 콘텐츠가 없으면 빈 상태 안내를 렌더한다", () => {
    mockUseAuth.mockReturnValue({ status: "authenticated", user: null });

    render(<FavoritesClient />);

    expect(screen.getByText("아직 찜한 콘텐츠가 없어요")).toBeInTheDocument();
  });

  it("찜한 콘텐츠를 카드로 렌더하고 상세 페이지로 링크한다", () => {
    mockUseAuth.mockReturnValue({ status: "authenticated", user: null });
    mockFavorites({ items: [makeContent({ id: "1", name: "쌍계사" })] });

    render(<FavoritesClient />);

    expect(screen.getByText("쌍계사")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /쌍계사/ })).toHaveAttribute(
      "href",
      "/contents/1",
    );
  });

  it("가장 최근에 찜한 콘텐츠를 목록 맨 앞에 보여준다(createdAt 기준, 응답 순서와 무관)", () => {
    mockUseAuth.mockReturnValue({ status: "authenticated", user: null });
    // 응답 배열 순서(쌍계사가 먼저)와 createdAt(화개장터가 더 최근)을
    // 일부러 어긋나게 둔다 — 배열 순서를 뒤집는 게 아니라 createdAt으로
    // 정렬한다는 걸 확인하기 위해서다.
    mockFavorites({
      items: [
        makeContent({
          id: "1",
          name: "쌍계사",
          createdAt: "2026-01-01T00:00:00Z",
        }),
        makeContent({
          id: "2",
          name: "화개장터",
          createdAt: "2026-02-01T00:00:00Z",
        }),
      ],
    });

    render(<FavoritesClient />);

    const names = screen
      .getAllByRole("heading", { level: 3 })
      .map((el) => el.textContent);
    expect(names).toEqual(["화개장터", "쌍계사"]);
  });

  it("담은 곳이 있으면 여행 조건을 정할 바구니 화면으로 보낸다", () => {
    mockUseAuth.mockReturnValue({ status: "authenticated", user: null });
    useBasketStore.setState({
      items: [
        {
          content: makeContent({ id: "1" }),
          addedAt: 1,
          priority: null,
          desiredStayMinutes: null,
        },
        {
          content: makeContent({ id: "2" }),
          addedAt: 2,
          priority: null,
          desiredStayMinutes: null,
        },
      ],
      hydrated: true,
    });

    render(<FavoritesClient />);

    expect(screen.getByRole("link", { name: "바구니 보기" })).toHaveAttribute(
      "href",
      "/basket",
    );
  });
});
