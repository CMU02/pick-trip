import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { StartCard } from "./StartCard";

type Props = Parameters<typeof StartCard>[0];

function setup(over: Partial<Props> = {}) {
  const props: Props = {
    tripDate: { startDate: "2027-01-09", nights: 1 },
    times: [null, "10:00"],
    travelModes: ["CAR"],
    isBlocked: false,
    onTime: vi.fn(),
    onToggleMode: vi.fn(),
    ...over,
  };
  render(<StartCard {...props} />);
  return props;
}
const time = (day: number) =>
  screen.getByRole("combobox", { name: `${day}일차 출발 시각` });

describe("StartCard", () => {
  it("날마다 날짜와 출발 시각을 보이고, 정하지 않은 날은 09:00이다", () => {
    setup();

    expect(screen.getByText("1월 9일 (토)")).toBeInTheDocument();
    expect(screen.getByText("1월 10일 (일)")).toBeInTheDocument();
    expect(time(1)).toHaveValue("09:00");
    expect(time(2)).toHaveValue("10:00");
  });

  it("날짜를 정하기 전에는 첫째 날만 둔다", () => {
    setup({ tripDate: null, times: [null] });

    expect(screen.getAllByRole("combobox")).toHaveLength(1);
    expect(screen.getByText("날짜를 고르면 보여요")).toBeInTheDocument();
  });

  it("30분씩 옮기거나 목록에서 고른다", async () => {
    const { onTime } = setup();

    await userEvent.click(
      screen.getByRole("button", { name: "1일차 출발 시각 30분 앞당기기" }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "2일차 출발 시각 30분 늦추기" }),
    );
    await userEvent.selectOptions(time(2), "18:00");

    expect(vi.mocked(onTime).mock.calls).toEqual([
      [1, "08:30"],
      [2, "10:30"],
      [2, "18:00"],
    ]);
  });

  it("버튼으로 옮긴 시각만 읽어 준다", async () => {
    const card = (times: (string | null)[]) => (
      <StartCard
        tripDate={null}
        times={times}
        travelModes={["CAR"]}
        isBlocked={false}
        onTime={vi.fn()}
        onToggleMode={vi.fn()}
      />
    );
    const { container, rerender } = render(card([null]));
    const spoken = container.querySelector("[aria-live='polite']");
    expect(spoken).toBeEmptyDOMElement();
    // 담이가 바꾼 때다.
    rerender(card(["10:00"]));
    expect(spoken).toBeEmptyDOMElement();

    await userEvent.click(
      screen.getByRole("button", { name: "1일차 출발 시각 30분 늦추기" }),
    );
    // 바꾸지 못했으면 읽지 않는다.
    expect(spoken).toBeEmptyDOMElement();
    rerender(card(["10:30"]));
    expect(spoken).toHaveTextContent("1일차 10:30 출발");
  });

  it("05:00보다 이르거나 18:00보다 늦출 수 없다", async () => {
    const { onTime } = setup({ times: ["05:00", "18:00"] });

    const earlier = screen.getByRole("button", {
      name: "1일차 출발 시각 30분 앞당기기",
    });
    const later = screen.getByRole("button", {
      name: "2일차 출발 시각 30분 늦추기",
    });
    expect(earlier).toHaveAttribute("aria-disabled", "true");
    expect(later).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(earlier);
    await userEvent.click(later);
    expect(onTime).not.toHaveBeenCalled();
  });

  it("담이가 정한 어중간한 시각도 그대로 보인다", () => {
    setup({ times: ["09:10", null] });

    expect(time(1)).toHaveValue("09:10");
  });

  it("이동수단은 켜고 끄며, 막힌 동안에는 첫째 날과 함께 흐리게 한다", async () => {
    const { onToggleMode } = setup({ isBlocked: true });

    const transit = screen.getByRole("button", { name: "대중교통" });
    expect(screen.getByRole("button", { name: "자동차" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(transit).toHaveAttribute("aria-pressed", "false");
    expect(transit).toHaveAttribute("aria-disabled", "true");
    expect(time(1)).toHaveAttribute("aria-disabled", "true");
    expect(time(2)).not.toHaveAttribute("aria-disabled");
    // 까닭은 화면이 알린다.
    await userEvent.click(transit);
    expect(onToggleMode).toHaveBeenCalledExactlyOnceWith("TRANSIT");
  });
});
