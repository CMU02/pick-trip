import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockReplace = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mockReplace, push: vi.fn() }),
}));

const mockUseAuth = vi.fn();
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => mockUseAuth() }));

import { useBasketStore } from "@/stores/basketStore";
import type { Content } from "@/types/content";

import { HomeClient } from "./HomeClient";

const PICK: Content = {
  id: "101",
  name: "가탄마을",
  region: "HADONG",
  category: "CULTURE",
  imageUrl: "https://tong.visitkorea.or.kr/x.jpg",
  address: "경상남도 하동군 화개면 탑리",
};

const basketOf = (count: number) =>
  Array.from({ length: count }, (_, i) => ({
    content: { ...PICK, id: String(i) },
    addedAt: 0,
    priority: null,
    desiredStayMinutes: null,
  }));

describe("HomeClient", () => {
  beforeEach(() => {
    localStorage.clear();
    useBasketStore.setState({ items: basketOf(2), hydrated: true });
    mockUseAuth.mockReturnValue({ status: "authenticated" });
  });

  it("비로그인이면 아무것도 그리지 않고 랜딩으로 되돌린다", () => {
    mockUseAuth.mockReturnValue({ status: "unauthenticated" });

    const { container } = render(<HomeClient picks={[PICK]} />);

    expect(container).toBeEmptyDOMElement();
    expect(mockReplace).toHaveBeenCalledWith("/");
  });

  it("세션을 확인하는 동안에는 보조 기술에 감춘 자리표시만 그린다", () => {
    mockUseAuth.mockReturnValue({ status: "loading" });

    const { container } = render(<HomeClient picks={[PICK]} />);

    expect(container.firstChild).toHaveAttribute("aria-hidden", "true");
    expect(container.firstChild).toHaveClass("member-only");
    expect(container.querySelector("a, button, input")).toBeNull();
    expect(screen.queryByText(/담았어요/)).not.toBeInTheDocument();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("로그인이 확인되면 같은 칸에 실제 내용을 채운다", () => {
    mockUseAuth.mockReturnValue({ status: "loading" });
    const { container, rerender } = render(<HomeClient picks={[PICK]} />);
    const layout = container.firstChild;

    mockUseAuth.mockReturnValue({ status: "authenticated" });
    rerender(<HomeClient picks={[PICK]} />);

    expect(container.firstChild).toBe(layout);
    expect(layout).not.toHaveAttribute("aria-hidden");
    expect(layout).not.toHaveClass("member-only");
    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "고른 곳을 하루 길로 이어 드려요",
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "가탄마을" })).toBeVisible();
    expect(screen.getByLabelText("담이에게 물어보기")).toBeInTheDocument();
  });

  it("추천이 없으면 추천 카드만 빠진다", () => {
    render(<HomeClient picks={[]} />);

    expect(
      screen.queryByRole("region", { name: "이번 주 가볼 만한 곳" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("region", { name: "어디로 갈까요?" }),
    ).toBeInTheDocument();
  });

  it("바로가기가 바구니, 탐색, 저장한 일정으로 이어지고 담은 곳 수를 알려 준다", () => {
    render(<HomeClient picks={[]} />);

    expect(
      screen.getByRole("link", { name: /바구니.*2곳을 담았어요/ }),
    ).toHaveAttribute("href", "/basket");
    expect(screen.getByText("2곳")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /탐색에서 직접 고르기/ }),
    ).toHaveAttribute("href", "/explore");
    expect(
      screen.getByRole("link", { name: /저장한 일정 보기/ }),
    ).toHaveAttribute("href", "/itineraries");
  });

  it("바구니가 비어 있으면 아직 담은 곳이 없다고 알려 준다", () => {
    useBasketStore.setState({ items: [], hydrated: true });

    render(<HomeClient picks={[]} />);

    expect(screen.getByText("아직 담은 곳이 없어요")).toBeInTheDocument();
    expect(screen.getByText("0곳")).toBeInTheDocument();
  });
});
