import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockReplace = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mockReplace }),
  usePathname: () => "/dashboard/for-you",
  useSearchParams: () => new URLSearchParams(),
}));

const mockUseAuth = vi.fn();
vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => mockUseAuth(),
}));

vi.mock("@/services/contentService", () => ({
  getContents: vi.fn(),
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
import type { Content } from "@/types/content";

import { ForYouClient } from "./ForYouClient";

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

const queryParams = {
  regions: ["HADONG", "YEONGJU", "YECHEON"],
  startDate: "2026-06-20",
  nights: 0,
};

function renderForYouClient(initialContents: Content[]) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <ForYouClient
        initialContents={initialContents}
        initialTotal={initialContents.length}
        queryParams={queryParams}
      />
    </QueryClientProvider>,
  );
}

describe("ForYouClient", () => {
  beforeEach(() => {
    mockReplace.mockClear();
    localStorage.clear();
    useBasketStore.setState({ items: [], hydrated: true });
  });

  it("unauthenticated면 아무것도 렌더하지 않고 '/'로 리다이렉트한다", () => {
    mockUseAuth.mockReturnValue({ status: "unauthenticated", user: null });

    renderForYouClient([makeContent()]);

    expect(screen.queryByText("쌍계사")).not.toBeInTheDocument();
    expect(mockReplace).toHaveBeenCalledWith("/");
  });

  it("loading이면 회원에게만 보이는 자리표시를 두고 리다이렉트하지 않는다", () => {
    mockUseAuth.mockReturnValue({ status: "loading", user: null });

    const { container } = renderForYouClient([makeContent()]);

    expect(container.firstChild).toHaveClass("member-only");
    expect(screen.queryByText("쌍계사")).not.toBeInTheDocument();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("authenticated면 추천 콘텐츠 그리드를 렌더한다", () => {
    mockUseAuth.mockReturnValue({
      status: "authenticated",
      user: { nickname: "김여행" },
    });

    renderForYouClient([makeContent()]);

    expect(
      screen.getByRole("heading", { level: 1, name: "김여행님을 위한 추천" }),
    ).toBeInTheDocument();
    expect(screen.getByText("쌍계사")).toBeInTheDocument();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("담은 곳이 있으면 여행 조건을 정할 바구니 화면으로 보낸다", () => {
    mockUseAuth.mockReturnValue({
      status: "authenticated",
      user: { nickname: "김여행" },
    });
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

    renderForYouClient([makeContent()]);

    expect(screen.getByRole("link", { name: "바구니 보기" })).toHaveAttribute(
      "href",
      "/basket",
    );
  });
});
