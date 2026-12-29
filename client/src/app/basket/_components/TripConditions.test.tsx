import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { EMPTY_TRIP } from "@/lib/dami/snapshot";
import type { DamiTrip } from "@/types/dami";

import { TripConditions } from "./TripConditions";

type Props = Parameters<typeof TripConditions>[0];

function setup(trip: Partial<DamiTrip> = {}, over: Partial<Props> = {}) {
  const props: Props = {
    trip: { ...EMPTY_TRIP, ...trip },
    today: "2027-01-04",
    isBlocked: false,
    isCalendarOpen: false,
    calendarRef: { current: null },
    onCalendarChange: vi.fn(),
    onChange: vi.fn().mockResolvedValue(true),
    ...over,
  };
  render(<TripConditions {...props} />);
  return props;
}
const chip = (name: string) => screen.getByRole("button", { name });

describe("TripConditions", () => {
  it("동행은 하나만 고르고, 고른 것을 다시 누르면 푼다", async () => {
    const { onChange } = setup({ companion: "WITH_KIDS" });

    expect(chip("아이와 함께")).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(chip("부모님과 함께"));
    await userEvent.click(chip("아이와 함께"));

    expect(vi.mocked(onChange).mock.calls).toEqual([
      [[{ kind: "companion", companion: "WITH_PARENTS" }]],
      [[{ kind: "companion", companion: null }]],
    ]);
  });

  it("담이에게 말로 전한 동행을 보이고, 누르면 뺀다", async () => {
    const { onChange } = setup({ companionNote: "친구들과" });

    expect(chip("친구들과")).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(chip("친구들과"));

    expect(onChange).toHaveBeenCalledExactlyOnceWith([
      { kind: "companion", companion: null },
    ]);
  });

  it("여행 스타일은 여러 개를 켜고 끈다", async () => {
    const { onChange } = setup({ styles: ["FOOD_FOCUSED"] });

    await userEvent.click(chip("자연 위주"));
    await userEvent.click(chip("음식 위주"));

    expect(vi.mocked(onChange).mock.calls).toEqual([
      [[{ kind: "styles", styles: ["NATURE_FOCUSED", "FOOD_FOCUSED"] }]],
      [[{ kind: "styles", styles: [] }]],
    ]);
  });

  it("정한 날짜를 보이고, 누르면 그 자리에서 달력을 연다", async () => {
    const { onCalendarChange } = setup({
      tripDate: { startDate: "2027-01-09", nights: 1 },
    });

    const button = chip("1월 9–10일 · 1박 2일");
    expect(button).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(button);
    expect(onCalendarChange).toHaveBeenCalledExactlyOnceWith(true);
  });

  it("날짜를 고르면 달력을 닫고 날짜 버튼으로 돌아간다", async () => {
    const { onChange, onCalendarChange } = setup({}, { isCalendarOpen: true });

    await userEvent.click(screen.getByRole("button", { name: /1월 9일/ }));
    await userEvent.click(screen.getByRole("button", { name: /1월 10일/ }));

    expect(onChange).toHaveBeenCalledExactlyOnceWith([
      {
        kind: "tripDate",
        tripDate: { startDate: "2027-01-09", nights: 1 },
      },
    ]);
    expect(onCalendarChange).toHaveBeenCalledExactlyOnceWith(false);
    expect(chip("날짜를 골라 주세요")).toHaveFocus();
  });

  it("바꾸지 못했으면 달력을 그대로 둔다", async () => {
    const { onCalendarChange } = setup(
      {},
      { isCalendarOpen: true, onChange: vi.fn().mockResolvedValue(false) },
    );

    await userEvent.click(screen.getByRole("button", { name: /1월 9일/ }));
    await userEvent.click(screen.getByRole("button", { name: /1월 9일/ }));

    expect(onCalendarChange).not.toHaveBeenCalled();
  });

  it("정한 날짜를 비우면 달력을 닫고 날짜 버튼으로 돌아간다", async () => {
    const { onChange, onCalendarChange } = setup(
      { tripDate: { startDate: "2027-01-09", nights: 1 } },
      { isCalendarOpen: true },
    );

    await userEvent.click(chip("날짜 비우기"));

    expect(onChange).toHaveBeenCalledExactlyOnceWith([
      { kind: "clearTripDate" },
    ]);
    expect(onCalendarChange).toHaveBeenCalledExactlyOnceWith(false);
    expect(chip("1월 9–10일 · 1박 2일")).toHaveFocus();
  });

  it("비우지 못했으면 달력을 그대로 둔다", async () => {
    const { onCalendarChange } = setup(
      { tripDate: { startDate: "2027-01-09", nights: 1 } },
      {
        isCalendarOpen: true,
        isBlocked: true,
        onChange: vi.fn().mockResolvedValue(false),
      },
    );

    expect(chip("날짜 비우기")).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(chip("날짜 비우기"));

    expect(onCalendarChange).not.toHaveBeenCalled();
  });

  it("날짜를 정하지 않았으면 비우는 버튼이 없다", () => {
    setup({ tripDate: null }, { isCalendarOpen: true });

    expect(screen.queryByRole("button", { name: "날짜 비우기" })).toBeNull();
  });

  it("막힌 동안에는 흐리게만 하고 누른 것은 알린다", async () => {
    const { onChange } = setup({}, { isBlocked: true });

    expect(chip("자연 위주")).toHaveAttribute("aria-disabled", "true");
    expect(chip("자연 위주")).toBeEnabled();
    await userEvent.click(chip("자연 위주"));
    expect(onChange).toHaveBeenCalledOnce();
  });
});
