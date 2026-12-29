import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";
import type { Day } from "@/types/itinerary";
import { DayCard } from "./DayCard";

const makeDay = (overrides: Partial<Day> = {}): Day => ({
  dayId: "day-1",
  dayIndex: 1,
  items: [
    {
      itemId: "item-1",
      contentId: "content-1",
      title: "쌍계사",
      order: 0,
      reason: "지역 대표 명소",
      pinned: false,
    },
  ],
  ...overrides,
});

describe("DayCard", () => {
  it("dayIndex 1을 1일차로 표시한다", () => {
    render(<DayCard day={makeDay({ dayIndex: 1 })} />);

    expect(screen.getByText("1일차")).toBeInTheDocument();
  });

  it("dayIndex 2를 2일차로 표시한다", () => {
    render(<DayCard day={makeDay({ dayIndex: 2 })} />);

    expect(screen.getByText("2일차")).toBeInTheDocument();
  });

  it("startContentId와 일치하는 첫 항목에만 출발 배지를 붙인다", () => {
    render(
      <DayCard
        day={makeDay({
          items: [
            {
              itemId: "item-1",
              contentId: "content-1",
              title: "쌍계사",
              order: 0,
              reason: "",
              pinned: false,
            },
            {
              itemId: "item-2",
              contentId: "content-2",
              title: "화개장터",
              order: 1,
              reason: "",
              pinned: false,
            },
          ],
        })}
        startContentId="content-1"
      />,
    );

    const badges = screen.getAllByText("출발");
    expect(badges).toHaveLength(1);
  });

  it("첫 항목이 아니면 contentId가 같아도 출발 배지를 붙이지 않는다", () => {
    // 시작 장소를 나중에(둘째 항목으로) 다시 방문하는 경우를 흉내낸다 —
    // "출발"은 그 날의 첫 스톱 자리에만 붙어야 한다.
    render(
      <DayCard
        day={makeDay({
          items: [
            {
              itemId: "item-1",
              contentId: "content-1",
              title: "쌍계사",
              order: 0,
              reason: "",
              pinned: false,
            },
            {
              itemId: "item-2",
              contentId: "content-2",
              title: "화개장터",
              order: 1,
              reason: "",
              pinned: false,
            },
          ],
        })}
        startContentId="content-2"
      />,
    );

    expect(screen.queryByText("출발")).not.toBeInTheDocument();
  });

  it("startContentId가 없으면 출발 배지를 렌더하지 않는다", () => {
    render(<DayCard day={makeDay()} />);

    expect(screen.queryByText("출발")).not.toBeInTheDocument();
  });

  it("day의 모든 장소를 렌더한다", () => {
    render(
      <DayCard
        day={makeDay({
          items: [
            {
              itemId: "item-1",
              contentId: "content-1",
              title: "쌍계사",
              order: 0,
              reason: "",
              pinned: false,
            },
            {
              itemId: "item-2",
              contentId: "content-2",
              title: "화개장터",
              order: 1,
              reason: "",
              pinned: false,
            },
          ],
        })}
      />,
    );

    expect(screen.getByText("쌍계사")).toBeInTheDocument();
    expect(screen.getByText("화개장터")).toBeInTheDocument();
  });

  it.each([
    ["서버가 1부터 매긴 순서", [1, 2]],
    ["편집하며 0부터 다시 매긴 순서", [0, 1]],
  ])("%s 모두 장소 번호를 1부터 매긴다", (_, orders) => {
    render(
      <DayCard
        day={makeDay({
          items: orders.map((order) => ({
            itemId: `item-${order}`,
            contentId: `content-${order}`,
            title: `장소 ${order}`,
            order,
            reason: "",
            pinned: false,
          })),
        })}
      />,
    );

    const rows = screen.getAllByRole("listitem");
    expect(within(rows[0]).getByText("1")).toBeInTheDocument();
    expect(within(rows[1]).getByText("2")).toBeInTheDocument();
  });

  it("첫 항목은 위로 이동 버튼이, 마지막 항목은 아래로 이동 버튼이 비활성화된다", () => {
    render(
      <DayCard
        day={makeDay({
          items: [
            {
              itemId: "item-1",
              contentId: "content-1",
              title: "쌍계사",
              order: 0,
              reason: "",
              pinned: false,
            },
            {
              itemId: "item-2",
              contentId: "content-2",
              title: "화개장터",
              order: 1,
              reason: "",
              pinned: false,
            },
          ],
        })}
        onMoveItem={vi.fn()}
      />,
    );

    const upButtons = screen.getAllByRole("button", { name: /위로 옮기기$/ });
    const downButtons = screen.getAllByRole("button", {
      name: /아래로 옮기기$/,
    });

    expect(upButtons[0]).toBeDisabled();
    expect(downButtons[0]).toBeEnabled();
    expect(upButtons[1]).toBeEnabled();
    expect(downButtons[1]).toBeDisabled();
  });

  it("항목의 위로 이동 버튼 클릭 시 dayId/itemId를 바인딩해 onMoveItem을 호출한다", async () => {
    const onMoveItem = vi.fn();
    render(
      <DayCard
        day={makeDay({
          dayId: "day-9",
          items: [
            {
              itemId: "item-2",
              contentId: "content-2",
              title: "화개장터",
              order: 1,
              reason: "",
              pinned: false,
            },
            {
              itemId: "item-1",
              contentId: "content-1",
              title: "쌍계사",
              order: 0,
              reason: "",
              pinned: false,
            },
          ],
        })}
        onMoveItem={onMoveItem}
      />,
    );

    const downButtons = screen.getAllByRole("button", {
      name: /아래로 옮기기$/,
    });
    await userEvent.click(downButtons[0]);

    expect(onMoveItem).toHaveBeenCalledWith("day-9", "item-2", "down");
  });

  it("편집 콜백이 없으면 컨트롤 버튼을 렌더하지 않는다", () => {
    render(<DayCard day={makeDay()} />);

    expect(
      screen.queryByRole("button", { name: /위로 옮기기$/ }),
    ).not.toBeInTheDocument();
  });

  it("date가 있으면 헤더에 'M월 D일 (요일)'을 덧붙인다", () => {
    render(<DayCard day={makeDay({ date: "2026-07-01" })} />);

    expect(screen.getByText("7월 1일 (수)")).toBeInTheDocument();
  });

  it("하루 이동 요약이 있으면 헤더에 차량 이동 값을 표시한다", () => {
    render(
      <DayCard
        day={makeDay({ totalTravelMinutes: 75, totalTravelKm: 12.4 })}
      />,
    );

    expect(screen.getByText("차량 이동")).toBeInTheDocument();
    expect(screen.getByText("1시간 15분 · 12.4km")).toBeInTheDocument();
  });

  it("이동값이 없으면 차량 이동 항목을 표시하지 않는다", () => {
    render(
      <DayCard
        day={makeDay({ totalTravelMinutes: null, totalTravelKm: null })}
      />,
    );

    expect(screen.queryByText("차량 이동")).not.toBeInTheDocument();
  });

  it("첫 장소의 startTime을 헤더의 출발 값으로 쓴다", () => {
    render(
      <DayCard
        day={makeDay({
          items: [
            {
              itemId: "item-1",
              contentId: "content-1",
              title: "쌍계사",
              order: 0,
              reason: "",
              pinned: false,
              startTime: "09:00",
              endTime: "10:30",
            },
          ],
        })}
      />,
    );

    const label = screen.getByText("출발");
    expect(label.nextElementSibling).toHaveTextContent("09:00");
  });

  it("길찾기 결과가 있으면 거리는 그것을, 시간은 시각표를 매긴 서버 합계를 쓴다", () => {
    render(
      <DayCard
        day={makeDay({ totalTravelMinutes: 75, totalTravelKm: 12.4 })}
        mapDay={{
          dayIndex: 1,
          points: [
            { lat: 35.1, lng: 127.7, contentId: "a", title: "A" },
            { lat: 35.2, lng: 127.8, contentId: "b", title: "B" },
          ],
          route: {
            totalDistanceMeters: 8300,
            totalDurationSeconds: 1200,
            segments: [{ distanceMeters: 8300, durationSeconds: 1200 }],
            path: [],
          },
        }}
      />,
    );

    expect(screen.getByText("1시간 15분 · 8.3km")).toBeInTheDocument();
    expect(screen.queryByText(/12\.4km/)).not.toBeInTheDocument();
  });

  it("route.segments가 있으면 장소 사이마다 이동 구간 pill을 렌더한다", () => {
    render(
      <DayCard
        day={makeDay({
          items: [
            {
              itemId: "i1",
              contentId: "c1",
              title: "A",
              order: 0,
              reason: "",
              pinned: false,
            },
            {
              itemId: "i2",
              contentId: "c2",
              title: "B",
              order: 1,
              reason: "",
              pinned: false,
            },
            {
              itemId: "i3",
              contentId: "c3",
              title: "C",
              order: 2,
              reason: "",
              pinned: false,
            },
          ],
        })}
        mapDay={{
          dayIndex: 1,
          points: [
            { lat: 35.1, lng: 127.7, contentId: "c1", title: "A" },
            { lat: 35.2, lng: 127.8, contentId: "c2", title: "B" },
            { lat: 35.3, lng: 127.9, contentId: "c3", title: "C" },
          ],
          route: {
            totalDistanceMeters: 12000,
            totalDurationSeconds: 1800,
            segments: [
              { distanceMeters: 4800, durationSeconds: 540 },
              { distanceMeters: 7200, durationSeconds: 1260 },
            ],
            path: [],
          },
        }}
      />,
    );

    expect(screen.getAllByText(/차로/)).toHaveLength(2);
  });

  it("route가 없으면 이동 구간 pill을 렌더하지 않는다", () => {
    render(
      <DayCard
        day={makeDay({
          items: [
            {
              itemId: "i1",
              contentId: "c1",
              title: "A",
              order: 0,
              reason: "",
              pinned: false,
            },
            {
              itemId: "i2",
              contentId: "c2",
              title: "B",
              order: 1,
              reason: "",
              pinned: false,
            },
          ],
        })}
      />,
    );

    expect(screen.queryByText(/차로/)).not.toBeInTheDocument();
  });

  describe("장소 사이의 이동", () => {
    const items = ["A", "B", "C"].map((title, order) => ({
      itemId: `i${title}`,
      contentId: title,
      title,
      order,
      reason: "",
      pinned: false,
    }));
    // 위도 0.01도는 약 1.1km다.
    const point = (title: string, number: number) => ({
      lat: 35 + number / 100,
      lng: 127.7,
      contentId: title,
      title,
      number,
    });
    const points = [point("A", 1), point("B", 2), point("C", 3)];
    const route = {
      totalDistanceMeters: 12000,
      totalDurationSeconds: 1800,
      segments: [
        { distanceMeters: 4800, durationSeconds: 540 },
        { distanceMeters: 7200, durationSeconds: 1260 },
      ],
      path: [],
    };
    const show = (props: Partial<ComponentProps<typeof DayCard>>) =>
      render(<DayCard day={makeDay({ items })} {...props} />);
    const legs = () =>
      screen.getAllByRole("listitem").map((row) => {
        const text = row.textContent ?? "";
        return /(차로|도로|직선).*$/.exec(text)?.[0] ?? null;
      });

    it("길을 아직 모르거나 찾지 못하면 직선거리라고 밝혀 적는다", () => {
      show({ mapDay: { dayIndex: 1, points, route: null } });

      expect(legs()).toEqual(["직선 약 1.1km", "직선 약 1.1km", null]);
      expect(screen.getByText("이동").nextSibling).toHaveTextContent(
        "직선 약 2.2km",
      );
      expect(screen.queryByText("차량 이동")).not.toBeInTheDocument();
    });

    it("대중교통 안에는 자동차 길이라고 밝혀 적는다", () => {
      show({
        travelMode: "TRANSIT",
        mapDay: { dayIndex: 1, points, route },
      });

      expect(legs()).toEqual([
        "도로 4.8km · 차로 약 9분",
        "도로 7.2km · 차로 약 21분",
        null,
      ]);
    });

    it("위치를 모르는 곳이 끼어 있으면 이어진 두 곳 사이만 적고, 하루 거리는 비운다", () => {
      show({
        mapDay: {
          dayIndex: 1,
          points: [point("B", 2), point("C", 3)],
          route: null,
        },
      });

      expect(legs()).toEqual([null, "직선 약 1.1km", null]);
      expect(screen.queryByText("이동")).not.toBeInTheDocument();
    });
  });

  it("dayNotes가 있으면 경고 스트립을 렌더한다", () => {
    render(
      <DayCard
        day={makeDay({ dayNotes: ["하루 일정이 21:00을 넘깁니다."] })}
      />,
    );

    expect(
      screen.getByText("하루 일정이 21:00을 넘깁니다."),
    ).toBeInTheDocument();
  });

  it("빈 날이면 비어 있다고 적고, 고칠 수 있을 때만 더하는 버튼을 둔다", async () => {
    const onAddPlace = vi.fn();
    const { rerender } = render(<DayCard day={makeDay({ items: [] })} />);
    expect(screen.getByText("이 날은 아직 비어 있어요")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();

    rerender(<DayCard day={makeDay({ items: [] })} onAddPlace={onAddPlace} />);
    await userEvent.click(
      screen.getByRole("button", { name: "이 날에 장소 더하기" }),
    );
    expect(onAddPlace).toHaveBeenCalledExactlyOnceWith("day-1");
  });

  it("시각에 붙일 말이 있으면 제목 아래에 한 번 적는다", () => {
    const note = "이동 시간을 모르는 구간은 빼고 이은 시각이에요";
    const { rerender } = render(<DayCard day={makeDay()} timeNote={note} />);
    expect(screen.getByText(note)).toBeInTheDocument();

    rerender(<DayCard day={makeDay()} />);
    expect(screen.queryByText(note)).not.toBeInTheDocument();
  });
});
