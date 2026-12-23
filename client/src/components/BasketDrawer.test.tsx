import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { BasketItem } from "@/types/basket";

import { BasketDrawer } from "./BasketDrawer";

const makeItem = (id: string, name: string): BasketItem => ({
  content: {
    id,
    name,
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

const defaultProps = {
  isOpen: false,
  onClose: vi.fn(),
  items: [],
  onRemove: vi.fn(),
  onSetPriority: vi.fn(),
  onClear: vi.fn(),
  canGenerate: false,
  onGenerate: vi.fn(),
};

describe("BasketDrawer", () => {
  it("isOpen=true일 때 항목 목록을 렌더한다", () => {
    const items = [makeItem("1", "쌍계사")];
    render(<BasketDrawer {...defaultProps} isOpen={true} items={items} />);
    expect(screen.getByText("쌍계사")).toBeInTheDocument();
  });

  it("닫혀 있으면 아무것도 누르거나 읽을 수 없다", () => {
    render(<BasketDrawer {...defaultProps} isOpen={false} />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("열리면 바구니라는 이름의 대화상자다", () => {
    render(<BasketDrawer {...defaultProps} isOpen={true} />);
    expect(screen.getByRole("dialog", { name: "바구니" })).toBeInTheDocument();
  });

  it("Esc와 닫기 버튼으로 닫는다", async () => {
    const onClose = vi.fn();
    render(<BasketDrawer {...defaultProps} isOpen={true} onClose={onClose} />);
    await userEvent.keyboard("{Escape}");
    await userEvent.click(screen.getByRole("button", { name: "바구니 닫기" }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("삭제와 우선순위를 해당 id로 알린다", async () => {
    const onRemove = vi.fn();
    const onSetPriority = vi.fn();
    render(
      <BasketDrawer
        {...defaultProps}
        isOpen={true}
        items={[makeItem("1", "쌍계사")]}
        onRemove={onRemove}
        onSetPriority={onSetPriority}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "꼭 가기" }));
    expect(onSetPriority).toHaveBeenCalledWith("1", "MUST");
    await userEvent.click(screen.getByRole("button", { name: "쌍계사 삭제" }));
    expect(onRemove).toHaveBeenCalledWith("1");
  });

  it("오버레이 클릭 시 onClose를 호출한다", async () => {
    const onClose = vi.fn();
    render(<BasketDrawer {...defaultProps} isOpen={true} onClose={onClose} />);
    await userEvent.click(screen.getByTestId("basket-drawer-backdrop"));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("전체 비우기 버튼 클릭 시 onClear를 호출한다", async () => {
    const onClear = vi.fn();
    const items = [makeItem("1", "쌍계사")];
    render(
      <BasketDrawer
        {...defaultProps}
        isOpen={true}
        items={items}
        onClear={onClear}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "전체 비우기" }));
    expect(onClear).toHaveBeenCalledOnce();
  });

  it("canGenerate=false이면 AI 일정 생성 버튼이 비활성화된다", () => {
    render(
      <BasketDrawer {...defaultProps} isOpen={true} canGenerate={false} />,
    );
    expect(screen.getByRole("button", { name: "AI 일정 생성" })).toBeDisabled();
  });

  it("canGenerate=true이면 AI 일정 생성 버튼이 활성화된다", () => {
    render(<BasketDrawer {...defaultProps} isOpen={true} canGenerate={true} />);
    expect(screen.getByRole("button", { name: "AI 일정 생성" })).toBeEnabled();
  });

  it("AI 일정 생성 버튼 클릭 시 onGenerate를 호출한다", async () => {
    const onGenerate = vi.fn();
    render(
      <BasketDrawer
        {...defaultProps}
        isOpen={true}
        canGenerate={true}
        onGenerate={onGenerate}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "AI 일정 생성" }));
    expect(onGenerate).toHaveBeenCalledOnce();
  });
});
