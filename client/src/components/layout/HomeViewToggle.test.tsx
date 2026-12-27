import { render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";

import { HomeViewToggle } from "./HomeViewToggle";

it.each([
  ["dashboard", "대시보드"],
  ["map", "지도"],
] as const)(
  "%s이면 두 링크 가운데 %s를 현재 화면으로 표시한다",
  (current, name) => {
    render(<HomeViewToggle current={current} />);

    const toggle = within(screen.getByRole("navigation", { name: "홈 보기" }));
    expect(toggle.getByRole("link", { name: "대시보드" })).toHaveAttribute(
      "href",
      "/dashboard",
    );
    expect(toggle.getByRole("link", { name: "지도" })).toHaveAttribute(
      "href",
      "/chat",
    );
    expect(toggle.getByRole("link", { current: "page" })).toHaveAccessibleName(
      name,
    );
  },
);
