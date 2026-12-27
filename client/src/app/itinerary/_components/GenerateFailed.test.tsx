import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { GenerateFailed } from "./GenerateFailed";

describe("GenerateFailed", () => {
  it("까닭을 알리고, 다시 시도하거나 바구니로 돌아가게 한다", async () => {
    const onRetry = vi.fn();
    render(
      <GenerateFailed
        error={{ message: "만들 수 있는 날짜가 아니에요.", traceId: "t-1" }}
        onRetry={onRetry}
      />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent(
      "만들 수 있는 날짜가 아니에요.",
    );
    expect(screen.getByText(/t-1/)).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "바구니로 돌아가기" }),
    ).toHaveAttribute("href", "/basket");
    await userEvent.click(screen.getByRole("button", { name: "다시 시도" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it("만들지 못했을 때는 이어서 저장할 수 있다고 하지 않는다", () => {
    render(
      <GenerateFailed
        error={{ code: "AUTH_REQUIRED", message: "로그인이 필요합니다." }}
        onRetry={vi.fn()}
      />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent(
      "로그인을 확인하지 못했어요. 잠시 후 다시 시도해 주세요.",
    );
  });

  it("로그인을 확인하지 못한 것이면 로그인하라고 하지 않고 다시 시도하라고 한다", () => {
    render(
      <GenerateFailed
        error={{ code: "AUTH_EXPIRED_TOKEN", message: "만료된 토큰입니다." }}
        onRetry={vi.fn()}
      />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent(
      "로그인을 확인하지 못했어요. 잠시 후 다시 시도해 주세요.",
    );
    expect(screen.queryByText(/토큰/)).not.toBeInTheDocument();
  });
});
