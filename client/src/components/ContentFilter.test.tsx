import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";

import { CATEGORY_LABELS, CONTENT_CATEGORY_ORDER } from "@/types/content";

import { ContentFilter } from "./ContentFilter";

function setup(overrides: Partial<ComponentProps<typeof ContentFilter>> = {}) {
  const props = {
    selectedCategories: [],
    keyword: "",
    onCategoryChange: vi.fn(),
    onKeywordChange: vi.fn(),
    ...overrides,
  };
  render(<ContentFilter {...props} />);
  return props;
}

describe("ContentFilter", () => {
  it("전체 다음에 종류를 CONTENT_CATEGORY_ORDER 순서대로 렌더한다", () => {
    setup();

    const chipLabels = screen
      .getAllByRole("button")
      .map((button) => button.textContent?.trim());
    const expected = [
      "전체",
      ...CONTENT_CATEGORY_ORDER.map((category) => CATEGORY_LABELS[category]),
    ];

    expect(chipLabels).toEqual(expected);
  });

  it("여러 개를 함께 고르고, 고른 것을 다시 누르면 뺀다", async () => {
    const props = setup({ selectedCategories: ["FOOD"] });

    await userEvent.click(screen.getByRole("button", { name: "자연" }));
    expect(props.onCategoryChange).toHaveBeenLastCalledWith(["FOOD", "NATURE"]);

    await userEvent.click(screen.getByRole("button", { name: "음식" }));
    expect(props.onCategoryChange).toHaveBeenLastCalledWith([]);
  });

  it("전체는 아무것도 고르지 않은 상태이고, 누르면 선택을 모두 푼다", async () => {
    const props = setup({ selectedCategories: ["FOOD", "NATURE"] });
    const all = screen.getByRole("button", { name: "전체" });
    expect(all).toHaveAttribute("aria-pressed", "false");

    await userEvent.click(all);

    expect(props.onCategoryChange).toHaveBeenCalledWith([]);
  });

  it("카테고리 칩 클릭 시 onCategoryChange를 호출한다", async () => {
    const props = setup();

    await userEvent.click(screen.getByRole("button", { name: "음식" }));

    expect(props.onCategoryChange).toHaveBeenCalledWith(["FOOD"]);
  });

  it("선택된 카테고리 칩은 aria-pressed=true 속성을 갖는다", () => {
    setup({ selectedCategories: ["FOOD"] });

    expect(screen.getByRole("button", { name: "음식" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: "자연" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  it("검색어 입력 시 onKeywordChange를 호출한다", async () => {
    const props = setup();

    await userEvent.type(
      screen.getByRole("searchbox", { name: "장소 검색" }),
      "쌍",
    );

    expect(props.onKeywordChange).toHaveBeenLastCalledWith("쌍");
  });
});
