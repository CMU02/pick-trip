import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockPush = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mockPush }) }));

import { useDamiStore } from "@/stores/damiStore";

import { AskDock } from "./AskDock";

describe("AskDock", () => {
  beforeEach(() => {
    useDamiStore.setState({ draft: null });
  });

  it("적은 말을 다듬어 담이에게 넘기고 채팅으로 간다", async () => {
    const user = userEvent.setup();
    render(<AskDock />);

    await user.type(
      screen.getByRole("textbox", { name: "담이에게 물어보기" }),
      "  영주 가고 싶어요 {Enter}",
    );

    expect(useDamiStore.getState().draft).toBe("영주 가고 싶어요");
    expect(mockPush).toHaveBeenCalledExactlyOnceWith("/chat");
  });

  it("예시를 누르면 그 문장을 바로 보낸다", async () => {
    const user = userEvent.setup();
    render(<AskDock />);

    await user.click(
      screen.getByRole("button", { name: "영주 1박 2일, 부모님과" }),
    );

    expect(useDamiStore.getState().draft).toBe("영주 1박 2일, 부모님과");
    expect(mockPush).toHaveBeenCalledExactlyOnceWith("/chat");
  });

  it("아무것도 적지 않고 보내면 빈 말 없이 채팅만 연다", async () => {
    const user = userEvent.setup();
    render(<AskDock />);

    await user.click(screen.getByRole("button", { name: "보내기" }));

    expect(useDamiStore.getState().draft).toBeNull();
    expect(mockPush).toHaveBeenCalledWith("/chat");
  });

  it("500자까지만 받고 지역 이름으로 만든 예를 보여 준다", () => {
    render(<AskDock />);

    const input = screen.getByLabelText("담이에게 물어보기");
    expect(input).toHaveAttribute("maxlength", "500");
    expect(input).toHaveAttribute(
      "placeholder",
      "예: 하동 당일치기, 아이와 함께 가요",
    );
  });
});
