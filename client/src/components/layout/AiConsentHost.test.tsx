import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { hasAiConsent, revokeAiConsent } from "@/lib/aiConsent";
import { requestAiConsent, useAiConsentStore } from "@/stores/aiConsentStore";
import { blockStorage, passDoubleTap } from "@/test/promptDialog";

const { nav, auth } = vi.hoisted(() => ({
  nav: { pathname: "/chat" },
  auth: {
    status: "authenticated",
    user: { uid: "u1" } as { uid: string } | null,
  },
}));
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ ...auth }) }));

import { AiConsentHost } from "./AiConsentHost";

const onAgree = vi.fn();
const onDecline = vi.fn();
const screenOf = (use: "talk" | "itinerary") => (
  <>
    <button
      type="button"
      onClick={() => requestAiConsent(use, onAgree, onDecline)}
    >
      보내기
    </button>
    <AiConsentHost />
  </>
);
const opener = () => screen.getByText("보내기");
const dialog = () => screen.queryByRole("dialog");

async function open(use: "talk" | "itinerary" = "talk") {
  const view = render(screenOf(use));
  await userEvent.click(opener());
  return view;
}

describe("AiConsentHost", () => {
  beforeEach(() => {
    revokeAiConsent();
    localStorage.clear();
    useAiConsentStore.setState({ request: null });
    nav.pathname = "/chat";
    auth.status = "authenticated";
    auth.user = { uid: "u1" };
    onAgree.mockReset();
    onDecline.mockReset();
  });

  it("묻기 전에는 아무것도 하지 않고, 동의하면 한 번만 하고 다시 묻지 않는다", async () => {
    await open();
    expect(onAgree).not.toHaveBeenCalled();
    await passDoubleTap();
    await userEvent.dblClick(
      screen.getByRole("button", { name: "동의하고 시작" }),
    );
    expect(onAgree).toHaveBeenCalledTimes(1);
    expect(dialog()).not.toBeInTheDocument();
    expect(hasAiConsent()).toBe(true);

    await userEvent.click(opener());
    expect(dialog()).not.toBeInTheDocument();
    expect(onAgree).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["나중에", () => userEvent.click(screen.getByText("나중에"))],
    ["Esc", () => userEvent.keyboard("{Escape}")],
    [
      "바깥 누르기",
      () =>
        userEvent.click(
          document.querySelector("[data-slot='dialog-overlay']") as Element,
          { pointerEventsCheck: 0 },
        ),
    ],
  ])("%s는 거절이고 누른 버튼으로 돌아온다", async (_, decline) => {
    await open();
    await passDoubleTap();
    await decline();
    expect(dialog()).not.toBeInTheDocument();
    expect(onAgree).not.toHaveBeenCalled();
    expect(onDecline).toHaveBeenCalledTimes(1);
    expect(hasAiConsent()).toBe(false);
    await waitFor(() => expect(opener()).toHaveFocus());
  });

  it("보내기를 두 번 누른 손가락이 동의나 거절을 누르지 않는다", async () => {
    await open();
    await userEvent.click(screen.getByText("동의하고 시작"));
    await userEvent.click(screen.getByText("나중에"));
    expect(dialog()).toBeInTheDocument();
    expect(onAgree).not.toHaveBeenCalled();
  });

  it("묻는 중에 또 부르면 창을 더 띄우지 않고 그 동작은 버린다", async () => {
    await open();
    const second = vi.fn();
    act(() => requestAiConsent("talk", second));
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    await passDoubleTap();
    await userEvent.click(screen.getByText("동의하고 시작"));
    expect(onAgree).toHaveBeenCalledTimes(1);
    expect(second).not.toHaveBeenCalled();
  });

  // 동의는 한 번뿐이라, 일정에서 동의한 사람도 대화가 간다는 것을 알아야 한다.
  it.each([
    ["talk", "담이와 대화하기 전에"],
    ["itinerary", "AI로 일정을 만들기 전에"],
  ] as const)("%s: 제목만 다르고 알리는 내용은 같다", async (use, title) => {
    await open(use);
    const box = within(screen.getByRole("dialog", { name: title }));
    expect(
      box.getByText(
        "담이의 답과 일정은 AI가 만들어요. 이때 아래 내용을 미국의 AI 회사 Anthropic에 보내요.",
      ),
    ).toBeVisible();
    for (const text of [
      "담이와 나눈 대화, 여행 조건, 바구니에 담은 곳",
      "계정 이름, 이메일",
      "보통 30일 안에 지워요",
      "AI 학습에는 쓰지 않아요",
      "이름이나 연락처는 대화에 적지 마세요.",
    ]) {
      expect(box.getByText(text)).toBeVisible();
    }
    // 새 탭으로 열어야 창과 적던 글이 남는다.
    const link = box.getByRole("link", { name: /개인정보처리방침/ });
    expect(link).toHaveAttribute("href", "/privacy");
    expect(link).toHaveAttribute("target", "_blank");
  });

  it("저장소가 막혀도 동의한 뒤에는 다시 묻지 않는다", async () => {
    blockStorage();
    await open();
    await passDoubleTap();
    await userEvent.click(screen.getByText("동의하고 시작"));
    await userEvent.click(opener());
    expect(dialog()).not.toBeInTheDocument();
    expect(onAgree).toHaveBeenCalledTimes(2);
  });

  it("안드로이드의 뒤로 가기는 화면을 옮기지 않고 거절한다", async () => {
    const watchers: { onclose: (() => void) | null; destroy: () => void }[] =
      [];
    vi.stubGlobal(
      "CloseWatcher",
      class {
        onclose: (() => void) | null = null;
        destroy = vi.fn();
        constructor() {
          watchers.push(this);
        }
      },
    );
    await open();
    await passDoubleTap();
    act(() => watchers.at(-1)?.onclose?.());
    expect(dialog()).not.toBeInTheDocument();
    expect(onDecline).toHaveBeenCalledTimes(1);
    expect(watchers.at(-1)?.destroy).toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("화면을 떠나면 거절로 본다", async () => {
    const { rerender } = await open();
    nav.pathname = "/explore";
    rerender(screenOf("talk"));
    expect(dialog()).not.toBeInTheDocument();
    expect(onDecline).toHaveBeenCalledTimes(1);
  });

  it("묻는 사이 다른 사람이 되면 앞사람의 동작을 잇지 않는다", async () => {
    const { rerender } = await open();
    auth.status = "unauthenticated";
    auth.user = null;
    rerender(screenOf("talk"));
    expect(dialog()).not.toBeInTheDocument();
    expect(onAgree).not.toHaveBeenCalled();
    await waitFor(() => expect(opener()).toHaveFocus());
  });

  it("묻는 사이 로그인 확인이 끝난 것으로는 닫지 않는다", async () => {
    auth.status = "loading";
    auth.user = null;
    const { rerender } = await open();
    auth.status = "authenticated";
    auth.user = { uid: "u1" };
    rerender(screenOf("talk"));
    expect(dialog()).toBeInTheDocument();
  });
});
