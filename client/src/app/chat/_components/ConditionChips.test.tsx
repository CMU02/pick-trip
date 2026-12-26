import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { ConditionChip } from "@/lib/dami/conditions";
import { EMPTY_TRIP } from "@/lib/dami/snapshot";

import { ConditionChips } from "./ConditionChips";

const CHIPS: ConditionChip[] = [
  { key: "REGION", label: "하동 전체" },
  { key: "TRIP_DATE", label: "1월 9일 · 당일치기" },
  { key: "COMPANION", label: "아이와 함께" },
  { key: "STYLES", label: "걷기 적게" },
];

type Props = Parameters<typeof ConditionChips>[0];

function setup(over: Partial<Props> = {}) {
  const props: Props = {
    chips: CHIPS,
    state: {
      trip: {
        ...EMPTY_TRIP,
        region: "HADONG",
        tripDate: { startDate: "2027-01-09", nights: 0 },
        companion: "WITH_KIDS",
        styles: ["LESS_WALKING"],
      },
      region: "HADONG",
      hasBasketItems: false,
      isMapAvailable: true,
    },
    hasPlaces: true,
    today: "2027-01-03",
    isDisabled: false,
    onApply: vi.fn(),
    ...over,
  };
  render(<ConditionChips {...props} />);
  return props;
}
const chip = (label: string) =>
  screen.getByRole("button", { name: `${label} 조건 고치기` });
const editor = (name: string) => screen.getByRole("group", { name });

describe("ConditionChips", () => {
  it("누르면 그 자리에서 선택지를 열고, 고르면 바꿀 내용을 알리고 닫는다", async () => {
    const { onApply } = setup();
    await userEvent.click(chip("아이와 함께"));
    expect(chip("아이와 함께")).toHaveAttribute("aria-expanded", "true");

    await userEvent.click(
      screen.getByRole("button", { name: "부모님과 함께" }),
    );
    expect(onApply).toHaveBeenCalledExactlyOnceWith({
      steps: [{ kind: "companion", companion: "WITH_PARENTS" }],
      prompt: "부모님과 함께 갈 만한 곳으로 다시 골라 줘",
      withMapView: true,
    });
    expect(chip("아이와 함께")).toHaveAttribute("aria-expanded", "false");
  });

  it("이미 고른 것을 누르면 닫기만 하고 칩으로 돌아간다", async () => {
    const { onApply } = setup();
    await userEvent.click(chip("아이와 함께"));
    const selected = within(editor("누구와 가는지 바꾸기")).getByRole(
      "button",
      { name: "아이와 함께" },
    );
    expect(selected).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(selected);
    expect(onApply).not.toHaveBeenCalled();
    expect(chip("아이와 함께")).toHaveFocus();
  });

  it("Esc로 닫으면 누른 칩으로 돌아간다", async () => {
    setup();
    await userEvent.click(chip("하동 전체"));
    screen.getByRole("button", { name: "영주" }).focus();
    await userEvent.keyboard("{Escape}");
    expect(
      screen.queryByRole("button", { name: "영주" }),
    ).not.toBeInTheDocument();
    expect(chip("하동 전체")).toHaveFocus();
  });

  it("날짜는 달력에서 고른다", async () => {
    const { onApply } = setup();
    await userEvent.click(chip("1월 9일 · 당일치기"));
    await userEvent.click(screen.getByRole("button", { name: /1월 10일 / }));
    await userEvent.click(screen.getByRole("button", { name: /1월 11일 / }));
    expect(onApply).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        steps: [
          {
            kind: "tripDate",
            tripDate: { startDate: "2027-01-10", nights: 1 },
          },
        ],
      }),
    );
  });

  it("취향은 여러 개를 고른 뒤 한 번에 바꾼다", async () => {
    const { onApply } = setup();
    await userEvent.click(chip("걷기 적게"));
    await userEvent.click(screen.getByRole("button", { name: "자연 위주" }));
    expect(onApply).not.toHaveBeenCalled();
    await userEvent.click(
      screen.getByRole("button", { name: "이대로 다시 고르기" }),
    );
    expect(onApply).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        steps: [{ kind: "styles", styles: ["LESS_WALKING", "NATURE_FOCUSED"] }],
      }),
    );
  });

  it("조건을 뺄 수 있고, 담은 곳이 있으면 지역은 뺄 수 없다", async () => {
    const { onApply, state } = setup();
    await userEvent.click(chip("아이와 함께"));
    await userEvent.click(screen.getByRole("button", { name: "이 조건 빼기" }));
    expect(onApply).toHaveBeenCalledWith(
      expect.objectContaining({
        steps: [{ kind: "companion", companion: null }],
      }),
    );

    render(
      <ConditionChips
        chips={[{ key: "REGION", label: "담은 하동" }]}
        state={{ ...state, hasBasketItems: true }}
        hasPlaces
        today="2027-01-03"
        isDisabled={false}
        onApply={vi.fn()}
      />,
    );
    await userEvent.click(chip("담은 하동"));
    expect(
      screen.queryByRole("button", { name: "이 조건 빼기" }),
    ).not.toBeInTheDocument();
  });

  it("기다리는 중에는 누를 수 없다", () => {
    setup({ isDisabled: true });
    expect(chip("아이와 함께")).toBeDisabled();
  });

  it("조건이 없으면 아무것도 그리지 않는다", () => {
    setup({ chips: [] });
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
