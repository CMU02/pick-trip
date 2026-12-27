import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";

import { StayStepper } from "./StayStepper";

type Props = Parameters<typeof StayStepper>[0];

function setup(over: Partial<Props> = {}) {
  const props: Props = {
    name: "쌍계사",
    minutes: 90,
    source: "picked",
    onStep: vi.fn(),
    onRetry: vi.fn(),
    ...over,
  };
  render(<StayStepper {...props} />);
  return props;
}
const step = (action: string) =>
  screen.getByRole("button", { name: `쌍계사 머무는 시간 10분 ${action}` });

it("바뀐 시간을 읽어 주고, 줄이고 늘릴 때 방향을 알린다", async () => {
  const { onStep } = setup({ source: "default" });

  expect(screen.getByText("1시간 30분")).toHaveAttribute("aria-live", "polite");
  expect(screen.getByText("장소 기본값이에요")).toBeInTheDocument();
  await userEvent.click(step("줄이기"));
  await userEvent.click(step("늘리기"));
  expect(vi.mocked(onStep).mock.calls).toEqual([[-1], [1]]);
});

it("직접 정한 시간에는 기본값이라고 적지 않는다", () => {
  setup();

  expect(screen.queryByText(/장소 기본값/)).toBeNull();
});

it.each([
  [10, "줄이기"],
  [480, "늘리기"],
])("%i분에서는 더 %s를 흐리게 하고 포커스는 남긴다", (minutes, action) => {
  setup({ minutes });

  expect(step(action)).toHaveAttribute("aria-disabled", "true");
  expect(step(action)).toBeEnabled();
});

it.each([
  ["loading", "장소 기본값을 불러오는 중이에요"],
  ["failed", "장소 기본값을 불러오지 못했어요"],
] as const)(
  "기본값을 모르면(%s) 바꾸지 못하고 까닭을 적는다",
  async (source, note) => {
    const { onStep } = setup({ minutes: 60, source });

    expect(screen.getByText(note)).toBeInTheDocument();
    for (const action of ["줄이기", "늘리기"]) {
      expect(step(action)).toHaveAttribute("aria-disabled", "true");
      await userEvent.click(step(action));
    }
    expect(onStep).not.toHaveBeenCalled();
  },
);

it("받지 못했으면 다시 시도하고, 사라질 버튼에 포커스를 두지 않는다", async () => {
  const { onRetry } = setup({ source: "failed" });

  await userEvent.click(
    screen.getByRole("button", { name: "쌍계사 장소 기본값 다시 시도" }),
  );

  expect(onRetry).toHaveBeenCalledOnce();
  expect(step("늘리기")).toHaveFocus();
});
