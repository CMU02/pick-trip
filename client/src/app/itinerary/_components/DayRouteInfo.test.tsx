import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { Day } from "@/types/itinerary";
import type { ItineraryMapDay, RouteResult } from "@/types/map";
import { DayRouteInfo } from "./DayRouteInfo";

const item = (id: string, order: number): Day["items"][number] => ({
  itemId: `item-${id}`,
  contentId: id,
  title: id,
  order,
  reason: "",
  pinned: false,
});

const day: Day = {
  dayId: "d1",
  dayIndex: 1,
  items: [item("A", 0), item("B", 1)],
};

const route: RouteResult = {
  totalDistanceMeters: 8300,
  totalDurationSeconds: 1200,
  segments: [{ distanceMeters: 8300, durationSeconds: 1200 }],
  path: [],
};

const mapDay = (overrides: Partial<ItineraryMapDay> = {}): ItineraryMapDay => ({
  dayIndex: 1,
  points: [
    { lat: 35.1, lng: 127.7, contentId: "A", title: "A" },
    { lat: 35.2, lng: 127.8, contentId: "B", title: "B" },
  ],
  route,
  ...overrides,
});

describe("DayRouteInfo", () => {
  it("좌표도 경로도 없으면 아무것도 렌더하지 않는다", () => {
    const { container } = render(
      <DayRouteInfo day={day} travelMode="CAR" hasAnyRoute={false} />,
    );

    expect(container).toBeEmptyDOMElement();
  });

  it("카카오맵 링크를 마지막 지점 기준으로 만든다", () => {
    render(
      <DayRouteInfo
        day={day}
        mapDay={mapDay({ route: null })}
        travelMode="CAR"
        hasAnyRoute={false}
      />,
    );

    expect(
      screen.getByRole("link", { name: /카카오맵에서 경로 열기/ }),
    ).toHaveAttribute("href", "https://map.kakao.com/link/to/B,35.2,127.8");
  });

  it("시간표 사이에 이미 이동을 넣은 날에는 구간 목록을 되풀이하지 않는다", () => {
    render(
      <DayRouteInfo day={day} mapDay={mapDay()} travelMode="CAR" hasAnyRoute />,
    );

    expect(screen.queryByText("1→2")).not.toBeInTheDocument();
  });

  it("좌표를 모르는 장소가 섞여 시간표에 못 넣은 날에는 구간 목록을 보여준다", () => {
    render(
      <DayRouteInfo
        day={{ ...day, items: [...day.items, item("C", 2)] }}
        mapDay={mapDay()}
        travelMode="CAR"
        hasAnyRoute
      />,
    );

    expect(screen.getByRole("listitem")).toHaveTextContent("20분 · 8.3km");
  });
});
