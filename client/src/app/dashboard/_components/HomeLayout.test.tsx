import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";

import { HomeLayout } from "./HomeLayout";

const slots = { week: null, region: null, shortcuts: [], dock: null };
const toggle = () => screen.queryByRole("navigation", { name: "홈 보기" });

it("제목 옆에서 대시보드와 지도를 오갈 수 있다", () => {
  render(<HomeLayout {...slots} />);

  expect(toggle()).toBeInTheDocument();
  expect(screen.getByRole("link", { current: "page" })).toHaveAccessibleName(
    "대시보드",
  );
});

it("자리표시에는 링크 대신 빈 상자를 둔다", () => {
  const { container } = render(<HomeLayout {...slots} isPlaceholder />);

  expect(toggle()).not.toBeInTheDocument();
  expect(container.querySelector("a")).toBeNull();
});
