import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const mockUsePathname = vi.fn();
vi.mock("next/navigation", () => ({ usePathname: () => mockUsePathname() }));

import { FooterSlot } from "./FooterSlot";

describe("FooterSlot", () => {
  it("담이 채팅에서는 푸터를 보여 주지 않는다", () => {
    mockUsePathname.mockReturnValue("/chat");
    render(<FooterSlot>푸터</FooterSlot>);
    expect(screen.queryByText("푸터")).not.toBeInTheDocument();
  });

  it("다른 화면에서는 그대로 보여 준다", () => {
    mockUsePathname.mockReturnValue("/explore");
    render(<FooterSlot>푸터</FooterSlot>);
    expect(screen.getByText("푸터")).toBeInTheDocument();
  });
});
