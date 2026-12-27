import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { RegionDialog } from "./RegionDialog";

const request = { region: "YEONGJU", dropCount: 2, keepCount: 1 } as const;

describe("RegionDialog", () => {
  it("물을 것이 없으면 그리지 않는다", () => {
    const { container } = render(
      <RegionDialog request={null} onAnswer={vi.fn()} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("남는 곳이 있으면 그 지역만 남길지 묻고, 승낙을 먼저 전한다", async () => {
    const onAnswer = vi.fn();
    render(<RegionDialog request={request} onAnswer={onAnswer} />);
    expect(
      screen.getByRole("alertdialog", { name: "영주만 남길까요?" }),
    ).toHaveTextContent(
      "한 여행에는 한 지역만 담을 수 있어요. 다른 지역에서 담은 2곳은 바구니에서 빠져요.",
    );
    await userEvent.click(
      screen.getByRole("button", { name: "영주만 남기기" }),
    );
    expect(onAnswer).toHaveBeenNthCalledWith(1, true);
  });

  it.each([
    ["YEONGJU", "바구니를 비우고 영주로 바꿀까요?"],
    ["HADONG", "바구니를 비우고 하동으로 바꿀까요?"],
  ] as const)("남는 곳이 없으면 비운다고 알린다(%s)", async (region, name) => {
    const onAnswer = vi.fn();
    render(
      <RegionDialog
        request={{ region, dropCount: 3, keepCount: 0 }}
        onAnswer={onAnswer}
      />,
    );
    expect(screen.getByRole("alertdialog", { name })).toHaveTextContent(
      "다른 지역에서 담은 3곳은 바구니에서 빠져요",
    );
    await userEvent.click(
      screen.getByRole("button", { name: "비우고 바꾸기" }),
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
