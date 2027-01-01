import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { grantAiConsent } from "@/lib/aiConsent";

import { Composer } from "./Composer";

const input = () => screen.getByRole("textbox", { name: "담이에게 물어보기" });

describe("Composer", () => {
  beforeEach(grantAiConsent);

  it("Enter로 보내고 입력창을 비운다", async () => {
    const onSend = vi.fn();
    render(<Composer isDisabled={false} onSend={onSend} />);
    await userEvent.type(input(), " 하동 가고 싶어 {Enter}");
    expect(onSend).toHaveBeenCalledExactlyOnceWith("하동 가고 싶어");
    expect(input()).toHaveValue("");
  });

  it("Shift+Enter는 줄을 바꾸고, 버튼으로 보낸다", async () => {
    const onSend = vi.fn();
    render(<Composer isDisabled={false} onSend={onSend} />);
    await userEvent.type(input(), "하나{Shift>}{Enter}{/Shift}둘");
    expect(onSend).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "보내기" }));
    expect(onSend).toHaveBeenCalledExactlyOnceWith("하나\n둘");
  });

  it("한글을 조합하는 중의 Enter로는 보내지 않는다", () => {
    const onSend = vi.fn();
    render(<Composer isDisabled={false} onSend={onSend} />);
    fireEvent.change(input(), { target: { value: "하동" } });
    fireEvent.keyDown(input(), { key: "Enter", isComposing: true });
    expect(onSend).not.toHaveBeenCalled();
  });

  it("답을 기다리는 동안에는 보내지 않고 쓰던 문장을 남긴다", async () => {
    const onSend = vi.fn();
    render(<Composer isDisabled onSend={onSend} />);
    await userEvent.type(input(), "다음 질문{Enter}");
    expect(onSend).not.toHaveBeenCalled();
    expect(input()).toHaveValue("다음 질문");
    expect(screen.getByRole("button", { name: "보내기" })).toBeDisabled();
  });

  it("빈 문장은 보낼 수 없다", async () => {
    const onSend = vi.fn();
    render(<Composer isDisabled={false} onSend={onSend} />);
    await userEvent.type(input(), "   {Enter}");
    expect(onSend).not.toHaveBeenCalled();
  });
});
