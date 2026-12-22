import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ClosingCta } from "./ClosingCta";

describe("ClosingCta", () => {
  it("여행 조건을 묻는 제목을 보여 준다", () => {
    render(<ClosingCta />);

    expect(
      screen.getByRole("region", { name: /어디로, 며칠,\s*누구와 가세요\?/ }),
    ).toBeInTheDocument();
  });

  it("AI 일정 짜기와 직접 둘러보기 링크를 보여 준다", () => {
    render(<ClosingCta />);

    expect(
      screen.getByRole("link", { name: "AI와 일정 짜기" }),
    ).toHaveAttribute(
      "href",
      "/select/conditions?regions=HADONG,YEONGJU,YECHEON",
    );
    expect(screen.getByRole("link", { name: "직접 둘러보기" })).toHaveAttribute(
      "href",
      "/explore",
    );
  });
});
