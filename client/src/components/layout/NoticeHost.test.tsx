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
