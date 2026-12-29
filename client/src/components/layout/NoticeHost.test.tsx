import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { dismissNotice, showNotice } from "@/stores/noticeStore";

import { NoticeHost } from "./NoticeHost";

beforeEach(() => dismissNotice());

describe("NoticeHost", () => {
  it("알림이 없어도 읽어 줄 자리는 있고, 알리면 그 자리에 나온다", () => {
    render(<NoticeHost />);
    const status = screen.getByRole("status");
    expect(status).toBeEmptyDOMElement();

    act(() => showNotice("대화를 지웠어요"));
    expect(status).toHaveTextContent("대화를 지웠어요");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();

    act(() => dismissNotice());
    expect(status).toBeEmptyDOMElement();
  });

  it("휴대폰에서는 글 길이에 맞춘 폭으로 가운데에, 위에서 내려오며 뜬다", () => {
    render(<NoticeHost />);
    act(() =>
      showNotice("바구니에 담았어요", { label: "되돌리기", onAction: vi.fn() }),
    );

    const status = screen.getByRole("status");
    expect(status).toHaveClass("pointer-events-none", "justify-center");
    const card = status.firstElementChild;
    expect(card).toHaveClass("max-md:max-w-full");
    expect(card).not.toHaveClass("max-md:w-full");
    expect(card).toHaveClass(
      "motion-safe:max-md:slide-in-from-top-4",
      "motion-safe:md:slide-in-from-bottom-4",
    );
    expect(screen.getByRole("button", { name: "되돌리기" })).toHaveClass(
      "max-md:h-11",
    );
  });

  it("버튼을 누르면 한 번 실행하고 알림을 닫는다", async () => {
    const onAction = vi.fn();
    render(<NoticeHost />);
    act(() => showNotice("대화를 지웠어요", { label: "되돌리기", onAction }));

    await userEvent.click(screen.getByRole("button", { name: "되돌리기" }));

    expect(onAction).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  it("버튼이 새 알림을 띄우면 그 알림은 남는다", async () => {
    render(<NoticeHost />);
    act(() =>
      showNotice("대화를 지웠어요", {
        label: "되돌리기",
        onAction: () => showNotice("대화를 되돌렸어요"),
      }),
    );

    await userEvent.click(screen.getByRole("button", { name: "되돌리기" }));

    expect(screen.getByRole("status")).toHaveTextContent("대화를 되돌렸어요");
  });
});
