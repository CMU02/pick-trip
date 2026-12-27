import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { ReopenedNote } from "./ReopenedNote";

describe("ReopenedNote", () => {
  it("지금 여행과 다른 지역의 대화임을 알리고 그 지역으로 바꿀 수 있다", async () => {
    const onSwitch = vi.fn();
    render(
      <ReopenedNote
        tripRegion="HADONG"
        talkRegion="YEONGJU"
        isDisabled={false}
        onSwitch={onSwitch}
      />,
    );
    expect(screen.getByRole("note")).toHaveTextContent(
      "지금 여행은 하동이에요. 이 대화는 영주 이야기예요. 이어서 물으면 하동 여행으로 답해요.",
    );
    await userEvent.click(
      screen.getByRole("button", { name: "영주로 바꾸기" }),
    );
    expect(onSwitch).toHaveBeenCalledTimes(1);
  });

  it("지역 이름의 받침에 맞게 쓴다", () => {
    render(
      <ReopenedNote
        tripRegion="YEONGJU"
        talkRegion="YECHEON"
        isDisabled={false}
        onSwitch={vi.fn()}
      />,
    );
    expect(screen.getByRole("note")).toHaveTextContent("지금 여행은 영주예요.");
    expect(
      screen.getByRole("button", { name: "예천으로 바꾸기" }),
    ).toBeInTheDocument();
  });
});
