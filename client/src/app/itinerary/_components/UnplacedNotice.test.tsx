import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { UnplacedNotice } from "./UnplacedNotice";

describe("UnplacedNotice", () => {
  it("제목과 함께 장소마다 이름과 사유를 목록으로 렌더한다", () => {
    render(
      <UnplacedNotice
        unplaced={[
          {
            contentId: "128503",
            title: "의신마을",
            reasonCode: "CLOSED",
            message: "여행 기간 동안 모두 휴무예요.",
          },
          {
            contentId: "128504",
            title: "쌍계사",
            // 모르는 사유 코드가 와도 message를 그대로 보여준다.
            reasonCode: "SOMETHING_NEW",
            message: "넣을 시간이 없었어요.",
          },
        ]}
      />,
    );

    expect(
      screen.getByRole("heading", { name: "일정에 넣지 못한 장소" }),
    ).toBeInTheDocument();
    const rows = within(screen.getByRole("list")).getAllByRole("listitem");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent(
      /의신마을.*여행 기간 동안 모두 휴무예요\./,
    );
    expect(rows[1]).toHaveTextContent(/쌍계사.*넣을 시간이 없었어요\./);
  });

  it("항목이 비면 아무것도 렌더하지 않는다", () => {
    const { container } = render(<UnplacedNotice unplaced={[]} />);

    expect(container).toBeEmptyDOMElement();
  });
});
