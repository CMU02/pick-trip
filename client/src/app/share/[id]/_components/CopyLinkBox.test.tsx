import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { CopyLinkBox } from "./CopyLinkBox";

describe("CopyLinkBox", () => {
  beforeEach(() => {
    Object.assign(navigator, {
      clipboard: { writeText: vi.fn().mockResolvedValue(undefined) },
    });
  });

  it("현재 페이지 URL을 선택할 수 있는 읽기 전용 칸에 보여준다", () => {
    render(<CopyLinkBox />);

    expect(screen.getByLabelText("공유 링크")).toHaveValue(
      window.location.href,
    );
    expect(screen.getByLabelText("공유 링크")).toHaveAttribute("readonly");
  });

  it("링크 복사 버튼 클릭 시 클립보드에 복사하고 복사됨을 보여준다", async () => {
    render(<CopyLinkBox />);

    await userEvent.click(screen.getByRole("button", { name: "링크 복사" }));

    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
      window.location.href,
    );
    expect(
      await screen.findByRole("button", { name: "복사됨" }),
    ).toBeInTheDocument();
  });

  it("복사가 막히면 주소를 골라 두고 직접 복사하라고 안내한다", async () => {
    vi.mocked(navigator.clipboard.writeText).mockRejectedValue(
      new Error("denied"),
    );
    render(<CopyLinkBox />);

    await userEvent.click(screen.getByRole("button", { name: "링크 복사" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "직접 복사해 주세요",
    );
    const input = screen.getByLabelText<HTMLInputElement>("공유 링크");
    expect(input).toHaveFocus();
    expect(input.selectionEnd).toBe(window.location.href.length);
    expect(
      screen.queryByRole("button", { name: "복사됨" }),
    ).not.toBeInTheDocument();
  });
});
