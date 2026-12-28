import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

import { HomeLayout } from "./HomeLayout";

const slots = { week: null, region: null, shortcuts: [], dock: null };
const toggle = () => screen.queryByRole("navigation", { name: "홈 보기" });

it("제목 옆에서 장소를 찾고 대시보드와 지도를 오갈 수 있다", () => {
  render(<HomeLayout {...slots} />);

  expect(screen.getByRole("search")).toBeInTheDocument();
  expect(toggle()).toBeInTheDocument();
  expect(screen.getByRole("link", { current: "page" })).toHaveAccessibleName(
    "대시보드",
  );
});

it("자리표시에는 누를 수 있는 것 대신 빈 상자를 둔다", () => {
  const { container } = render(<HomeLayout {...slots} isPlaceholder />);

  expect(toggle()).not.toBeInTheDocument();
  expect(container.querySelector("a, button, input")).toBeNull();
});
