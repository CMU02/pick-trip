import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockPush = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
  usePathname: () => "/basket",
}));

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ status: "authenticated" }),
}));
let mockFavoriteItems: Content[] = [];
vi.mock("@/hooks/useFavorites", () => ({
  useFavorites: () => ({
    items: mockFavoriteItems,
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
import type { BasketItem } from "@/types/basket";
import type { Content } from "@/types/content";

import { BasketPageClient } from "./BasketPageClient";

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

const makeItem = (overrides: Partial<Content> = {}): BasketItem => ({
  content: makeContent(overrides),
  addedAt: Date.now(),
  priority: null,
  desiredStayMinutes: null,
});

const originalHydrate = useBasketStore.getState().hydrate;

function setBasket(items: BasketItem[]) {
  useBasketStore.setState({ items, hydrated: true });
}

describe("BasketPageClient", () => {
  beforeEach(() => {
    mockPush.mockClear();
    mockFavoriteItems = [];
    localStorage.clear();
    useBasketStore.setState({ items: [], hydrated: true });
  });

  it("바구니가 비어 있으면 안내 문구와 여행 조건 페이지 링크를 보여준다", () => {
    render(<BasketPageClient />);

    expect(screen.getByText("아직 담은 곳이 없어요")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /여행 조건 정하러 가기/ }),
    ).toHaveAttribute(
      "href",
      "/select/conditions?regions=HADONG,YEONGJU,YECHEON",
    );
  });

  it("비어 있으면 탐색에서 담으러 갈 수 있다", () => {
    render(<BasketPageClient />);

    expect(screen.getByRole("link", { name: "탐색에서 담기" })).toHaveAttribute(
      "href",
      "/explore",
    );
  });

  it("바구니를 복원하기 전에는 빈 안내를 보여주지 않는다", () => {
    useBasketStore.setState({ items: [], hydrated: false, hydrate: () => {} });

    render(<BasketPageClient />);

    expect(screen.getByRole("status")).toHaveTextContent("불러오는 중");
    expect(screen.queryByText("아직 담은 곳이 없어요")).toBeNull();

    useBasketStore.setState({ hydrate: originalHydrate });
  });

  it("담은 콘텐츠를 상세 링크가 걸린 카드로 렌더한다", () => {
    setBasket([
      makeItem({ id: "1", name: "쌍계사" }),
      makeItem({ id: "2", name: "최참판댁" }),
    ]);

    render(<BasketPageClient />);

    expect(screen.getByRole("link", { name: /쌍계사/ })).toHaveAttribute(
      "href",
      "/contents/1",
    );
    expect(screen.getByRole("link", { name: /최참판댁/ })).toHaveAttribute(
      "href",
      "/contents/2",
    );
  });

  it("담긴 지역이 하나면 지역 선택을 보여주지 않는다", () => {
    setBasket([
      makeItem({ id: "1", region: "HADONG" }),
      makeItem({ id: "2", region: "HADONG" }),
    ]);

    render(<BasketPageClient />);

    expect(screen.queryByRole("button", { name: /지역 선택/ })).toBeNull();
  });

  it("여러 지역이 담기면 지역을 골라 걸러 본다", async () => {
    setBasket([
      makeItem({ id: "1", name: "쌍계사", region: "HADONG" }),
      makeItem({ id: "2", name: "부석사", region: "YEONGJU" }),
    ]);

    render(<BasketPageClient />);

    await userEvent.click(screen.getByRole("button", { name: /지역 선택/ }));
    await userEvent.click(screen.getByRole("option", { name: "영주" }));

    expect(screen.queryByRole("link", { name: /쌍계사/ })).toBeNull();
    expect(screen.getByRole("link", { name: /부석사/ })).toBeInTheDocument();
  });

  it("머무는 시간과 우선순위를 정하면 요약에 반영된다", async () => {
    setBasket([makeItem({ id: "1" }), makeItem({ id: "2", name: "부석사" })]);

    render(<BasketPageClient />);

    await userEvent.selectOptions(
      screen.getByRole("combobox", { name: "쌍계사 머무는 시간" }),
      "90",
    );
    const must = within(
      screen.getByRole("group", { name: "쌍계사 우선순위" }),
    ).getByRole("button", { name: "꼭 가기" });
    await userEvent.click(must);

    expect(must).toHaveAttribute("aria-pressed", "true");
    expect(useBasketStore.getState().items[0]).toMatchObject({
      priority: "MUST",
      desiredStayMinutes: 90,
    });
    expect(screen.getByText("1시간 30분, 1곳은 AI가 정함")).toBeInTheDocument();

    await userEvent.click(must);
    expect(useBasketStore.getState().items[0].priority).toBeNull();
  });

  it("한 곳을 빼거나 전체를 비울 수 있고, 찜 버튼이 있다", async () => {
    setBasket([makeItem({ id: "1" }), makeItem({ id: "2", name: "부석사" })]);

    render(<BasketPageClient />);

    expect(screen.getAllByRole("button", { name: /찜하기$/ })).toHaveLength(2);

    await userEvent.click(screen.getByRole("button", { name: "쌍계사 삭제" }));
    expect(useBasketStore.getState().items).toHaveLength(1);
    expect(
      screen.getByRole("button", { name: "여행 날짜 고르기" }),
    ).toBeDisabled();

    await userEvent.click(screen.getByRole("button", { name: "전체 비우기" }));
    expect(screen.getByText("아직 담은 곳이 없어요")).toBeInTheDocument();
  });

  it("찜 버튼 이름은 그대로 두고 눌림으로 찜 여부를 알린다", () => {
    mockFavoriteItems = [makeContent({ id: "1" })];
    setBasket([makeItem({ id: "1" }), makeItem({ id: "2", name: "부석사" })]);

    render(<BasketPageClient />);

    expect(
      screen.getByRole("button", { name: "쌍계사 찜하기" }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(
      screen.getByRole("button", { name: "부석사 찜하기" }),
    ).toHaveAttribute("aria-pressed", "false");
  });

  it("2개 이상이면 여행 날짜 고르기 시 담긴 지역으로 여행 조건 페이지로 이동한다", async () => {
    setBasket([
      makeItem({ id: "1", region: "HADONG" }),
      makeItem({ id: "2", region: "YEONGJU" }),
    ]);

    render(<BasketPageClient />);

    await userEvent.click(
      screen.getByRole("button", { name: "여행 날짜 고르기" }),
    );

    expect(mockPush).toHaveBeenCalledWith(
      "/select/conditions?regions=HADONG,YEONGJU",
    );
  });
});
