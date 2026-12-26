import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { RegionDialog } from "./RegionDialog";

const request = { region: "YEONGJU", dropCount: 2 } as const;

describe("RegionDialog", () => {
  it("물을 것이 없으면 그리지 않는다", () => {
    const { container } = render(
      <RegionDialog request={null} onAnswer={vi.fn()} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("몇 곳이 빠지는지 알리고, 승낙을 먼저 전한다", async () => {
    const onAnswer = vi.fn();
    render(<RegionDialog request={request} onAnswer={onAnswer} />);
    expect(
      screen.getByRole("alertdialog", { name: "영주 여행으로 정할까요?" }),
    ).toHaveTextContent("2곳은 바구니에서 빠져요");
    await userEvent.click(
      screen.getByRole("button", { name: "영주만 남기기" }),
    );
    expect(onAnswer).toHaveBeenNthCalledWith(1, true);
  });

  it("그대로 두거나 Esc를 누르면 거절이다", async () => {
    const onAnswer = vi.fn();
    render(<RegionDialog request={request} onAnswer={onAnswer} />);
    await userEvent.click(screen.getByRole("button", { name: "그대로 두기" }));
    await userEvent.keyboard("{Escape}");
    expect(onAnswer).toHaveBeenCalled();
    expect(onAnswer).not.toHaveBeenCalledWith(true);
  });
});
