import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";

import { CATEGORY_LABELS, CONTENT_CATEGORY_ORDER } from "@/types/content";
import { REGION_LABELS, REGIONS } from "@/types/region";

import { ExploreFilters } from "./ExploreFilters";

function setup(overrides: Partial<ComponentProps<typeof ExploreFilters>> = {}) {
  const props = {
    region: null,
    categories: [],
    keyword: "",
    hasIds: false,
    onRegionChange: vi.fn(),
    onCategoriesChange: vi.fn(),
    onKeywordChange: vi.fn(),
    onClearIds: vi.fn(),
    ...overrides,
  };
  render(<ExploreFilters {...props} />);
  return props;
}

const group = (name: string) => within(screen.getByRole("group", { name }));
const labelsIn = (name: string) =>
  group(name)
    .getAllByRole("button")
    .map((button) => button.textContent);

describe("ExploreFilters", () => {
  it("전체 다음에 지역과 종류를 정한 순서대로 둔다", () => {
    setup();

    expect(labelsIn("지역")).toEqual([
      "전체",
      ...REGIONS.map((region) => REGION_LABELS[region]),
    ]);
    expect(labelsIn("종류")).toEqual([
      "전체",
      ...CONTENT_CATEGORY_ORDER.map((category) => CATEGORY_LABELS[category]),
    ]);
  });

  it("고른 지역을 눌린 상태로 알리고, 전체를 누르면 푼다", async () => {
    const props = setup({ region: "HADONG" });
    const regions = group("지역");
    expect(regions.getByRole("button", { name: "하동" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(regions.getByRole("button", { name: "전체" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );

    await userEvent.click(regions.getByRole("button", { name: "영주" }));
    expect(props.onRegionChange).toHaveBeenLastCalledWith("YEONGJU");
    await userEvent.click(regions.getByRole("button", { name: "전체" }));
    expect(props.onRegionChange).toHaveBeenLastCalledWith(null);
  });

  it("종류는 여러 개를 함께 고르고, 고른 것을 다시 누르면 뺀다", async () => {
    const props = setup({ categories: ["FOOD"] });
    const food = screen.getByRole("button", { name: "음식" });
    expect(food).toHaveAttribute("aria-pressed", "true");

    await userEvent.click(screen.getByRole("button", { name: "자연" }));
    expect(props.onCategoriesChange).toHaveBeenLastCalledWith([
      "FOOD",
      "NATURE",
    ]);
    await userEvent.click(food);
    expect(props.onCategoriesChange).toHaveBeenLastCalledWith([]);
  });

  it("종류의 전체는 아무것도 고르지 않은 상태이고, 누르면 모두 푼다", async () => {
    const props = setup({ categories: ["FOOD", "NATURE"] });
    const all = group("종류").getByRole("button", { name: "전체" });
    expect(all).toHaveAttribute("aria-pressed", "false");

    await userEvent.click(all);
    expect(props.onCategoriesChange).toHaveBeenCalledWith([]);
  });

  it("검색어를 적으면 알린다", async () => {
    const props = setup();

    await userEvent.type(
      screen.getByRole("searchbox", { name: "장소 검색" }),
      "쌍",
    );

    expect(props.onKeywordChange).toHaveBeenLastCalledWith("쌍");
  });

  it("테마로 고른 곳을 보고 있을 때만 푸는 칩을 둔다", async () => {
    const props = setup({ hasIds: true });

    await userEvent.click(
      screen.getByRole("button", { name: "테마로 고른 곳 해제" }),
    );
    expect(props.onClearIds).toHaveBeenCalledOnce();
  });
});
