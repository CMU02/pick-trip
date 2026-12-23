import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { installKakaoMock, uninstallKakaoMock } from "@/test/kakaoMapMock";
import type { Day } from "@/types/itinerary";
import type { ItineraryMapData } from "@/types/map";

vi.mock("@/lib/kakaoMapLoader", () => ({
  loadKakaoMaps: () => Promise.resolve(),
  onKakaoMapsLateReady: () => () => {},
}));

import { DayMapPanel, hasMapArea } from "./DayMapPanel";

const day = (overrides: Partial<Day> = {}): Day => ({
  dayId: "d1",
  dayIndex: 1,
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
  totalTravelMinutes: 30,
  totalTravelKm: 12,
  ...overrides,
});

const mapData = (
  route: ItineraryMapData["days"][number]["route"] = null,
): ItineraryMapData => ({
  status: "ready",
  days: [
    {
      dayIndex: 1,
      points: [
        { lat: 35.1, lng: 127.7, contentId: "c1", title: "A" },
        { lat: 35.2, lng: 127.8, contentId: "c2", title: "B" },
      ],
      route,
    },
  ],
});

const layoutProps = {
  selectedDayIndex: 0,
  heightClassName: "h-60",
  expandable: { expanded: false, onToggle: () => {} },
};

describe("hasMapArea", () => {
  it("좌표를 푸는 중이면 자리를 잡고, 다 풀었는데 하나도 없으면 두지 않는다", () => {
    expect(hasMapArea({ status: "loading", days: [] })).toBe(true);
    expect(hasMapArea({ status: "ready", days: [] })).toBe(false);
    expect(hasMapArea(mapData())).toBe(true);
  });
});

describe("DayMapPanel", () => {
  beforeEach(() => {
    installKakaoMock();
  });
  afterEach(() => {
    uninstallKakaoMock();
  });

  it("좌표를 푸는 동안에는 위치가 없다고 하지 않고, 다 풀고도 없으면 안내한다", async () => {
    const { rerender } = render(
      <DayMapPanel
        {...layoutProps}
        days={[day()]}
        mapData={{ status: "loading", days: [] }}
      />,
    );
    expect(await screen.findByText("지도를 불러오는 중…")).toBeInTheDocument();
    expect(
      screen.queryByText("위치 정보가 있는 장소가 없어요"),
    ).not.toBeInTheDocument();

    rerender(
      <DayMapPanel
        {...layoutProps}
        days={[day()]}
        mapData={{ status: "ready", days: [] }}
      />,
    );
    expect(
      await screen.findByText("위치 정보가 있는 장소가 없어요"),
    ).toBeInTheDocument();
  });

  it("펼치기 버튼은 상태에 맞는 이름을 갖고 누르면 토글을 부른다", async () => {
    const onToggle = vi.fn();
    const { rerender } = render(
      <DayMapPanel
        {...layoutProps}
        days={[day()]}
        mapData={mapData()}
        expandable={{ expanded: false, onToggle }}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "지도 확대" }));
    expect(onToggle).toHaveBeenCalledTimes(1);

    rerender(
      <DayMapPanel
        {...layoutProps}
        days={[day()]}
        mapData={mapData()}
        expandable={{ expanded: true, onToggle }}
      />,
    );
    expect(
      screen.getByRole("button", { name: "지도 축소" }),
    ).toBeInTheDocument();
  });

  it("route가 없으면 백엔드 이동 합계로 폴백한다", () => {
    render(<DayMapPanel {...layoutProps} days={[day()]} mapData={mapData()} />);

    expect(screen.getByText("2곳 · 30분 · 12km")).toBeInTheDocument();
  });

  it("지도 위 요약 배지에 일차와 장소 수를 보여준다", () => {
    render(
      <DayMapPanel
        {...layoutProps}
        days={[day()]}
        mapData={mapData({
          totalDistanceMeters: 8300,
          totalDurationSeconds: 1200,
          segments: [{ distanceMeters: 8300, durationSeconds: 1200 }],
          path: [],
        })}
      />,
    );

    expect(screen.getByText("1일차")).toBeInTheDocument();
    expect(screen.getByText("2곳 · 20분 · 8.3km")).toBeInTheDocument();
  });

  it("이동 요약이 없어도 배지에 '·'로 끝나는 빈 값이 남지 않는다", () => {
    render(
      <DayMapPanel
        {...layoutProps}
        days={[day({ totalTravelMinutes: null, totalTravelKm: null })]}
        mapData={mapData()}
      />,
    );

    expect(screen.getByText("2곳")).toBeInTheDocument();
  });

  it("요약 배지에 pointer-events-none이 걸려 있다", () => {
    const { container } = render(
      <DayMapPanel {...layoutProps} days={[day()]} mapData={mapData()} />,
    );

    const badge = screen.getByText("1일차").closest("div.pointer-events-none");
    expect(badge).not.toBeNull();
    expect(container.querySelector(".pointer-events-none")).toBe(badge);
  });
});
