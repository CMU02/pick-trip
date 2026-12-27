import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { AdjustmentsNotice } from "./AdjustmentsNotice";

describe("AdjustmentsNotice", () => {
  it("조정 항목을 모두 렌더한다", () => {
    render(
      <AdjustmentsNotice
        adjustments={[
          "'쌍계사'는 1일차(수) 휴무여서 2일차로 옮겼습니다.",
          "점심 시간에 맞춰 '화개장터'를 앞으로 당겼습니다.",
        ]}
      />,
    );

    expect(
      screen.getByText("AI가 일정을 이렇게 조정했어요"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("'쌍계사'는 1일차(수) 휴무여서 2일차로 옮겼습니다."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("점심 시간에 맞춰 '화개장터'를 앞으로 당겼습니다."),
    ).toBeInTheDocument();
  });

  it("항목이 비면 아무것도 렌더하지 않는다", () => {
    const { container } = render(<AdjustmentsNotice adjustments={[]} />);

    expect(container).toBeEmptyDOMElement();
  });

  it("밤 12시에 잘린 시간은 조정한 것이 없어도 알린다", () => {
    render(
      <AdjustmentsNotice
        adjustments={[]}
        clipped={[{ title: "쌍계사", lostMinutes: 40 }]}
      />,
    );

    expect(
      screen.getByText("밤 12시를 넘겨서 쌍계사에 머무는 시간이 40분 줄었어요"),
    ).toBeInTheDocument();
  });
});
