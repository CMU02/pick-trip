import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { RoutePoint, RouteResult } from "@/types/map";
import { DayRouteLegs } from "./DayRouteLegs";

const points: RoutePoint[] = [
  { lat: 35.1, lng: 127.7, contentId: "a", title: "최참판댁" },
  { lat: 35.2, lng: 127.8, contentId: "b", title: "고하버거" },
  { lat: 35.3, lng: 127.9, contentId: "c", title: "쌍계사" },
];

const route: RouteResult = {
  totalDistanceMeters: 12_000,
  totalDurationSeconds: 1800,
  segments: [
    { distanceMeters: 4800, durationSeconds: 540 },
    { distanceMeters: 7200, durationSeconds: 1260 },
  ],
  path: [],
};

describe("DayRouteLegs", () => {
  it("좌표가 없어 건너뛴 구간만 시간표의 번호로 적는다", () => {
    const [first, second, third] = points;
    render(
      <DayRouteLegs
        points={[
          { ...first, number: 1 },
          { ...second, number: 3 },
          { ...third, number: 4 },
        ]}
        route={route}
      />,
    );

    const row = screen.getByRole("listitem");
    expect(row).toHaveTextContent("1→3");
    expect(row).toHaveTextContent("최참판댁 → 고하버거");
    expect(row).toHaveTextContent("9분 · 4.8km");
  });

  it("이웃한 구간뿐이면 시간표와 겹치므로 렌더하지 않는다", () => {
    const { container } = render(
      <DayRouteLegs points={points} route={route} />,
    );

    expect(container).toBeEmptyDOMElement();
  });

  it("route가 없으면 아무것도 렌더하지 않는다", () => {
    const { container } = render(<DayRouteLegs points={points} route={null} />);

    expect(container).toBeEmptyDOMElement();
  });
});
