import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockPush = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mockPush }) }));

import { HomeSearch } from "./HomeSearch";

const input = () =>
  screen.getByRole("searchbox", { name: "장소, 지역 이름으로 검색" });

describe("HomeSearch", () => {
  beforeEach(() => {
    mockPush.mockClear();
  });

  it.each([
    ["하동", "HADONG"],
    ["  하동군 ", "HADONG"],
    ["영주시", "YEONGJU"],
    ["예천", "YECHEON"],
  ])("지역 이름이면 지역으로 간다: '%s'", async (text, region) => {
    const user = userEvent.setup();
    render(<HomeSearch />);

    await user.type(input(), `${text}{Enter}`);

    expect(mockPush).toHaveBeenCalledExactlyOnceWith(
      `/explore?region=${region}`,
    );
  });

  it.each(["부석사", "하동 카페", "하동시장", "A&B #1"])(
    "아니면 모든 지역에서 찾는다: '%s'",
    async (text) => {
      const user = userEvent.setup();
      render(<HomeSearch />);

      await user.type(input(), ` ${text} {Enter}`);

      const [href] = mockPush.mock.calls[0];
      const url = new URL(href, "http://localhost");
      expect(url.pathname).toBe("/explore");
      expect([...url.searchParams]).toEqual([["q", text]]);
    },
  );

  it.each(["", "   "])("비었으면 탐색을 그대로 연다: '%s'", async (text) => {
    const user = userEvent.setup();
    render(<HomeSearch />);

    if (text) await user.type(input(), text);
    await user.click(screen.getByRole("button", { name: "검색" }));

    expect(mockPush).toHaveBeenCalledExactlyOnceWith("/explore");
  });
});
