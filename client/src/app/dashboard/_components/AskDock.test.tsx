import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockPush = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mockPush }) }));

import { grantAiConsent, revokeAiConsent } from "@/lib/aiConsent";
import { useAiConsentStore } from "@/stores/aiConsentStore";
import { useDamiStore } from "@/stores/damiStore";
import type { DamiMessage } from "@/types/dami";

import { AskDock } from "./AskDock";

const TALK: DamiMessage[] = [{ id: "1", role: "user", text: "하동 가요" }];

describe("AskDock", () => {
  beforeEach(() => {
    mockPush.mockClear();
    grantAiConsent();
    useAiConsentStore.setState({ request: null });
    useDamiStore.setState({ draft: null, hydrated: true, messages: [] });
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

  it("동의하기 전에는 넘기지 않고, 거절하면 적던 말이 그대로 남는다", async () => {
    revokeAiConsent();
    render(<AskDock />);
    const input = screen.getByLabelText("담이에게 물어보기");
    await userEvent.type(input, "영주 가요{Enter}");

    const { request } = useAiConsentStore.getState();
    expect(request?.use).toBe("talk");
    expect(input).toHaveValue("영주 가요");
    expect(useDamiStore.getState().draft).toBeNull();
    expect(mockPush).not.toHaveBeenCalled();

    act(() => request?.onAgree());
    expect(useDamiStore.getState().draft).toBe("영주 가요");
    expect(mockPush).toHaveBeenCalledExactlyOnceWith("/chat");
  });

  it("예시 칩은 입력창을 채우고 초점을 옮기기만 한다", async () => {
    const user = userEvent.setup();
    render(<AskDock />);
    const input = screen.getByLabelText("담이에게 물어보기");
    await user.type(input, "적던 말");

    await user.click(
      screen.getByRole("button", { name: "영주 1박 2일, 부모님과" }),
    );

    expect(input).toHaveValue("영주 1박 2일, 부모님과");
    expect(input).toHaveFocus();
    expect(useDamiStore.getState().draft).toBeNull();
    expect(mockPush).not.toHaveBeenCalled();

    await user.keyboard(" 가요{Enter}");
    expect(useDamiStore.getState().draft).toBe("영주 1박 2일, 부모님과 가요");
    expect(mockPush).toHaveBeenCalledExactlyOnceWith("/chat");
  });

  it("이어 갈 대화가 있으면 맨 앞 칩이 그 대화로 간다", () => {
    useDamiStore.setState({ messages: TALK });
    render(<AskDock />);

    const [first] = screen.getAllByRole("listitem");
    expect(
      within(first).getByRole("link", { name: "담이와 하던 대화 잇기" }),
    ).toHaveAttribute("href", "/chat");
  });

  it.each([
    ["이어 갈 대화가 없으면", { hydrated: true, messages: [] }],
    ["대화를 아직 불러오지 않았으면", { hydrated: false, messages: TALK }],
  ])("%s 잇기 칩이 없다", (_, state) => {
    useDamiStore.setState(state);
    render(<AskDock />);

    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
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
