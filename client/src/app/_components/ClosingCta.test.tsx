import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockPush = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mockPush }) }));

const mockQueueDraft = vi.fn();
vi.mock("@/stores/damiStore", () => ({
  useDamiStore: { getState: () => ({ queueDraft: mockQueueDraft }) },
}));

import { grantAiConsent, revokeAiConsent } from "@/lib/aiConsent";
import { useAiConsentStore } from "@/stores/aiConsentStore";

import { ClosingCta } from "./ClosingCta";

describe("ClosingCta", () => {
  beforeEach(() => {
    grantAiConsent();
    useAiConsentStore.setState({ request: null });
    mockPush.mockClear();
    mockQueueDraft.mockClear();
  });

  it("여행 조건을 묻는 제목과 둘러보기 링크를 보여 준다", () => {
    render(<ClosingCta />);

    expect(
      screen.getByRole("region", { name: /어디로, 며칠,\s*누구와 가세요\?/ }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "직접 둘러보기" })).toHaveAttribute(
      "href",
      "/explore",
    );
  });

  it("적은 문장을 담이 채팅으로 넘긴다", async () => {
    const user = userEvent.setup();
    render(<ClosingCta />);

    await user.type(
      screen.getByRole("textbox", { name: "담이에게 물어보기" }),
      " 영주 1박 2일 {Enter}",
    );

    expect(mockQueueDraft).toHaveBeenCalledExactlyOnceWith("영주 1박 2일");
    expect(mockPush).toHaveBeenCalledExactlyOnceWith("/chat");
  });

  it("동의하기 전에는 넘기지 않고, 거절하면 적던 말이 그대로 남는다", async () => {
    revokeAiConsent();
    render(<ClosingCta />);
    const input = screen.getByRole("textbox", { name: "담이에게 물어보기" });
    await userEvent.type(input, "영주 가요{Enter}");

    const { request } = useAiConsentStore.getState();
    expect(request?.use).toBe("talk");
    expect(input).toHaveValue("영주 가요");
    expect(mockQueueDraft).not.toHaveBeenCalled();
    expect(mockPush).not.toHaveBeenCalled();

    act(() => request?.onAgree());
    expect(mockQueueDraft).toHaveBeenCalledExactlyOnceWith("영주 가요");
    expect(mockPush).toHaveBeenCalledExactlyOnceWith("/chat");
  });

  it("비워 둔 채 누르면 아무 말도 보내지 않고 채팅만 연다", async () => {
    const user = userEvent.setup();
    render(<ClosingCta />);

    await user.click(screen.getByRole("button", { name: "물어보기" }));

    expect(mockQueueDraft).not.toHaveBeenCalled();
    expect(mockPush).toHaveBeenCalledExactlyOnceWith("/chat");
  });
});
