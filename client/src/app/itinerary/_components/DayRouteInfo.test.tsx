import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { ItineraryMapDay, RouteResult } from "@/types/map";
import { DayRouteInfo } from "./DayRouteInfo";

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
      <DayRouteInfo travelMode="CAR" hasAnyRoute={false} />,
    );

    expect(container).toBeEmptyDOMElement();
  });

  it("카카오맵 링크가 그날의 모든 곳을 차례로 지난다", () => {
    render(
      <DayRouteInfo
        mapDay={mapDay({ route: null })}
        travelMode="CAR"
        hasAnyRoute={false}
      />,
    );

    expect(
      screen.getByRole("link", { name: /카카오맵에서 경로 열기/ }),
    ).toHaveAttribute(
      "href",
      "https://map.kakao.com/link/by/CAR/A,35.1,127.7/B,35.2,127.8",
    );
  });

  it("한 곳뿐이면 그곳으로 가는 길을 연다", () => {
    render(
      <DayRouteInfo
        mapDay={mapDay({
          points: [{ lat: 35.1, lng: 127.7, contentId: "A", title: "A/B" }],
          route: null,
        })}
        travelMode="CAR"
        hasAnyRoute={false}
      />,
    );

    expect(
      screen.getByRole("link", { name: /카카오맵에서 경로 열기/ }),
    ).toHaveAttribute("href", "https://map.kakao.com/link/to/A%2FB,35.1,127.7");
  });

  it("시간표 사이에 이미 이동을 넣은 구간은 되풀이하지 않는다", () => {
    render(<DayRouteInfo mapDay={mapDay()} travelMode="CAR" hasAnyRoute />);

    expect(screen.queryByText("1→2")).not.toBeInTheDocument();
  });

  it("좌표를 모르는 곳을 건너뛴 구간은 따로 보여준다", () => {
    const [from, to] = mapDay().points;
    render(
      <DayRouteInfo
        mapDay={mapDay({
          points: [
            { ...from, number: 1 },
            { ...to, number: 3 },
          ],
        })}
        travelMode="CAR"
        hasAnyRoute
      />,
    );

    expect(screen.getByRole("listitem")).toHaveTextContent("20분 · 8.3km");
    expect(screen.getByText("1→3")).toBeInTheDocument();
  });
});
