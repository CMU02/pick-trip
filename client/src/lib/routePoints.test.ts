import { describe, expect, it } from "vitest";

import type { Item } from "@/types/itinerary";
import { toRoutePoints } from "./routePoints";

const item = (contentId: string, order: number): Item => ({
  itemId: `item-${contentId}`,
  contentId,
  title: `장소 ${contentId}`,
  order,
  reason: "",
  pinned: false,
});

const coord = { lat: 35.1, lng: 127.7 };

describe("toRoutePoints", () => {
  it("좌표가 없는 곳은 빼지만 번호는 차지하게 한다", () => {
    const points = toRoutePoints(
      [item("a", 1), item("bad", 2), item("b", 3)],
      (id) => (id === "bad" ? null : coord),
    );

    expect(points).toEqual([
      { ...coord, contentId: "a", title: "장소 a", number: 1 },
      { ...coord, contentId: "b", title: "장소 b", number: 3 },
    ]);
  });

  it("order가 0부터든 1부터든 배열 순서대로 1부터 매긴다", () => {
    for (const start of [0, 1]) {
      const points = toRoutePoints(
        [item("a", start), item("b", start + 1)],
        () => coord,
      );
      expect(points.map((p) => p.number)).toEqual([1, 2]);
    }
  });
});
