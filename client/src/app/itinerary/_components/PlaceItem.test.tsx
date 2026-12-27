import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { Item } from "@/types/itinerary";
import { PlaceItem } from "./PlaceItem";

const makeItem = (overrides: Partial<Item> = {}): Item => ({
  itemId: "item-1",
  contentId: "content-1",
  title: "쌍계사",
  order: 0,
  reason: "지역 대표 명소",
  pinned: false,
  ...overrides,
});

describe("PlaceItem", () => {
  it("장소 이름과 배치 이유를 표시한다", () => {
    render(
      <PlaceItem
        number={1}
        item={makeItem({ title: "쌍계사", reason: "천년 고찰" })}
      />,
    );

    expect(screen.getByText("쌍계사")).toBeInTheDocument();
    expect(screen.getByText("천년 고찰")).toBeInTheDocument();
  });

  it("이름을 누르면 그 장소의 상세로 간다", () => {
    render(<PlaceItem number={1} item={makeItem({ contentId: "a/1" })} />);

    expect(screen.getByRole("link", { name: "쌍계사" })).toHaveAttribute(
      "href",
      "/contents/a%2F1",
    );
  });

  it("isDisabled면 고치는 버튼을 모두 막는다", () => {
    render(
      <PlaceItem
        number={1}
        item={makeItem()}
        isDisabled
        onMoveUp={vi.fn()}
        onMoveDown={vi.fn()}
        onRemove={vi.fn()}
        onTogglePinned={vi.fn()}
        onOpenReplacePicker={vi.fn()}
      />,
    );

    const buttons = screen.getAllByRole("button");
    expect(buttons).toHaveLength(5);
    for (const button of buttons) expect(button).toBeDisabled();
  });

  it("reason이 빈 문자열이면 이유 텍스트를 렌더하지 않는다", () => {
    render(<PlaceItem number={1} item={makeItem({ reason: "" })} />);

    expect(screen.queryByText("천년 고찰")).not.toBeInTheDocument();
  });

  it("편집 콜백이 없으면 컨트롤 버튼을 렌더하지 않는다", () => {
    render(<PlaceItem number={1} item={makeItem()} />);

    expect(
      screen.queryByRole("button", { name: "쌍계사 위로 옮기기" }),
    ).not.toBeInTheDocument();
  });

  it("pinned=true이면 고정 뱃지를 표시한다", () => {
    render(<PlaceItem number={1} item={makeItem({ pinned: true })} />);

    expect(screen.getByText("고정")).toBeInTheDocument();
  });

  it("startTime·endTime이 둘 다 있으면 머무는 시간을 표시한다", () => {
    render(
      <PlaceItem
        number={1}
        item={makeItem({ startTime: "09:30", endTime: "11:00" })}
      />,
    );

    expect(screen.getByText("09:30")).toBeInTheDocument();
    expect(screen.getByText("11:00")).toBeInTheDocument();
    expect(screen.getByText("1시간 30분 머물기")).toBeInTheDocument();
  });

  it("분류를 알면 머무는 시간 앞에 함께 적는다", () => {
    render(
      <PlaceItem
        number={1}
        item={makeItem({ startTime: "09:30", endTime: "11:00" })}
        place={{ imageUrl: null, category: "CULTURE" }}
      />,
    );

    expect(screen.getByText("문화 · 1시간 30분 머물기")).toBeInTheDocument();
  });

  it("방문 시각이 한쪽만 있으면 머무는 시간을 표시하지 않는다", () => {
    const { rerender } = render(
      <PlaceItem
        number={1}
        item={makeItem({ startTime: "09:30", endTime: null })}
      />,
    );
    expect(screen.getByText("09:30")).toBeInTheDocument();
    expect(screen.queryByText(/머물기/)).not.toBeInTheDocument();

    rerender(
      <PlaceItem
        number={1}
        item={makeItem({ startTime: null, endTime: null })}
      />,
    );
    expect(screen.queryByText(/머물기/)).not.toBeInTheDocument();
  });

  it("v3: inclinePenaltyMinutes가 0보다 크면 오르막 캡션을 표시한다", () => {
    render(
      <PlaceItem
        number={1}
        item={makeItem({
          elevationGainMeters: 120.5,
          inclinePenaltyMinutes: 12,
        })}
      />,
    );

    expect(
      screen.getByText("오르막 반영 +12분 · 상승 121m"),
    ).toBeInTheDocument();
  });

  it("v3: inclinePenaltyMinutes가 0이거나 없으면 오르막 캡션을 표시하지 않는다", () => {
    const { rerender } = render(
      <PlaceItem
        number={1}
        item={makeItem({ elevationGainMeters: 0, inclinePenaltyMinutes: 0 })}
      />,
    );
    expect(screen.queryByText(/오르막 반영/)).not.toBeInTheDocument();

    rerender(<PlaceItem number={1} item={makeItem()} />);
    expect(screen.queryByText(/오르막 반영/)).not.toBeInTheDocument();
  });

  it("방문 시각이 없어도 시각 열 placeholder를 유지한다", () => {
    render(
      <PlaceItem
        number={1}
        item={makeItem({ startTime: null, endTime: null })}
      />,
    );

    // 시각이 없을 때도 타임라인 정렬을 위해 · placeholder를 둔다.
    expect(screen.getByText("·")).toBeInTheDocument();
  });

  it("notes가 있으면 경고 문구를 모두 렌더한다", () => {
    render(
      <PlaceItem
        number={1}
        item={makeItem({
          notes: [
            "개장 전 도착이라 09:30까지 대기가 필요합니다.",
            "방문 예정일이 휴무일입니다.",
          ],
        })}
      />,
    );

    expect(
      screen.getByText("개장 전 도착이라 09:30까지 대기가 필요합니다."),
    ).toBeInTheDocument();
    expect(screen.getByText("방문 예정일이 휴무일입니다.")).toBeInTheDocument();
  });

  it("notes가 없으면 경고 목록을 렌더하지 않는다", () => {
    render(<PlaceItem number={1} item={makeItem({ notes: [] })} />);

    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });

  it("isFirst=true이면 위로 이동 버튼이 비활성화된다", () => {
    render(
      <PlaceItem
        number={1}
        item={makeItem()}
        isFirst
        onMoveUp={vi.fn()}
        onMoveDown={vi.fn()}
      />,
    );

    expect(
      screen.getByRole("button", { name: "쌍계사 위로 옮기기" }),
    ).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "쌍계사 아래로 옮기기" }),
    ).toBeEnabled();
  });

  it("isLast=true이면 아래로 이동 버튼이 비활성화된다", () => {
    render(
      <PlaceItem
        number={1}
        item={makeItem()}
        isLast
        onMoveUp={vi.fn()}
        onMoveDown={vi.fn()}
      />,
    );

    expect(
      screen.getByRole("button", { name: "쌍계사 아래로 옮기기" }),
    ).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "쌍계사 위로 옮기기" }),
    ).toBeEnabled();
  });

  it("위/아래 이동 버튼 클릭 시 각 콜백을 호출한다", async () => {
    const onMoveUp = vi.fn();
    const onMoveDown = vi.fn();
    render(
      <PlaceItem
        number={1}
        item={makeItem()}
        onMoveUp={onMoveUp}
        onMoveDown={onMoveDown}
      />,
    );

    await userEvent.click(
      screen.getByRole("button", { name: "쌍계사 위로 옮기기" }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "쌍계사 아래로 옮기기" }),
    );

    expect(onMoveUp).toHaveBeenCalledTimes(1);
    expect(onMoveDown).toHaveBeenCalledTimes(1);
  });

  it("고정 버튼 클릭 시 onTogglePinned를 호출한다", async () => {
    const onTogglePinned = vi.fn();
    render(
      <PlaceItem
        number={1}
        item={makeItem()}
        onTogglePinned={onTogglePinned}
      />,
    );

    await userEvent.click(screen.getByRole("button", { name: /고정/ }));

    expect(onTogglePinned).toHaveBeenCalledTimes(1);
  });

  it("바꾸기 버튼 클릭 시 onOpenReplacePicker를 호출한다", async () => {
    const onOpenReplacePicker = vi.fn();
    render(
      <PlaceItem
        number={1}
        item={makeItem()}
        onOpenReplacePicker={onOpenReplacePicker}
      />,
    );

    await userEvent.click(
      screen.getByRole("button", { name: "쌍계사 다른 곳으로 바꾸기" }),
    );

    expect(onOpenReplacePicker).toHaveBeenCalledTimes(1);
  });

  describe("빼기", () => {
    const removeButton = () =>
      screen.getByRole("button", { name: "쌍계사 일정에서 빼기" });

    it("어디를 빼는지 묻고, 빼기를 눌러야 뺀다", async () => {
      const onRemove = vi.fn();
      render(<PlaceItem number={1} item={makeItem()} onRemove={onRemove} />);

      await userEvent.click(removeButton());
      expect(onRemove).not.toHaveBeenCalled();
      expect(
        screen.getByRole("group", { name: "쌍계사를 일정에서 뺄까요?" }),
      ).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "취소" })).toHaveFocus();

      await userEvent.click(screen.getByRole("button", { name: "빼기" }));
      expect(onRemove).toHaveBeenCalledTimes(1);
    });

    it("취소하면 묻던 것을 거두고 누르던 버튼으로 돌아온다", async () => {
      const onRemove = vi.fn();
      render(<PlaceItem number={1} item={makeItem()} onRemove={onRemove} />);
      await userEvent.click(removeButton());
      await userEvent.click(screen.getByRole("button", { name: "취소" }));

      expect(screen.queryByRole("group")).not.toBeInTheDocument();
      expect(removeButton()).toHaveFocus();
      expect(onRemove).not.toHaveBeenCalled();
    });

    it("연달아 두 번 눌러도 확인 없이 빠지지 않는다", async () => {
      const onRemove = vi.fn();
      render(<PlaceItem number={1} item={makeItem()} onRemove={onRemove} />);
      await userEvent.dblClick(removeButton());

      expect(onRemove).not.toHaveBeenCalled();
    });

    it("묻는 동안에는 다른 곳으로 바꾸거나 옮기지 못한다", async () => {
      render(
        <PlaceItem
          number={1}
          item={makeItem()}
          onRemove={vi.fn()}
          onOpenReplacePicker={vi.fn()}
        />,
      );
      await userEvent.click(removeButton());

      expect(screen.getAllByRole("button").map((el) => el.textContent)).toEqual(
        ["취소", "빼기"],
      );
    });
  });

  it("addedByAi=true이면 AI 추천 배지를 표시한다", () => {
    render(<PlaceItem number={1} item={makeItem({ addedByAi: true })} />);

    expect(screen.getByText("AI 추천")).toBeInTheDocument();
  });

  it("addedForRest=true이면 휴식 배지와 reason(삽입 사유)을 표시한다", () => {
    render(
      <PlaceItem
        number={1}
        item={makeItem({
          addedForRest: true,
          reason: "누적 도보 시간이 90분을 넘어 휴식을 추가했어요",
        })}
      />,
    );

    expect(screen.getByText("휴식")).toBeInTheDocument();
    expect(
      screen.getByText("누적 도보 시간이 90분을 넘어 휴식을 추가했어요"),
    ).toBeInTheDocument();
  });

  it("addedByAi와 addedForRest가 둘 다 없으면 두 배지 모두 렌더하지 않는다", () => {
    render(<PlaceItem number={1} item={makeItem()} />);

    expect(screen.queryByText("AI 추천")).not.toBeInTheDocument();
    expect(screen.queryByText("휴식")).not.toBeInTheDocument();
  });

  it("isStartPoint=true이면 출발 배지를 표시한다", () => {
    render(<PlaceItem number={1} item={makeItem()} isStartPoint />);

    expect(screen.getByText("출발")).toBeInTheDocument();
  });

  it("isStartPoint가 없으면 출발 배지를 렌더하지 않는다", () => {
    render(<PlaceItem number={1} item={makeItem()} />);

    expect(screen.queryByText("출발")).not.toBeInTheDocument();
  });
});
