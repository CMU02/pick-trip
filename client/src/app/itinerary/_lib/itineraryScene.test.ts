import { describe, expect, it } from "vitest";

import type { BasketItem } from "@/types/basket";
import type { Day } from "@/types/itinerary";
import type { ItineraryMapDay, RouteResult } from "@/types/map";

import { buildDayScene, buildWaitingScene } from "./itineraryScene";

const day = (ids: string[], dayIndex = 1): Day => ({
  dayId: `day-${dayIndex}`,
  dayIndex,
  // 서버는 order를 1부터 매긴다.
  items: ids.map((id, index) => ({
    itemId: `item-${id}`,
    contentId: id,
    title: `장소 ${id}`,
    order: index + 1,
    reason: "",
    pinned: false,
    startTime: `1${index}:00`,
    endTime: `1${index + 1}:00`,
  })),
});
const route: RouteResult = {
  totalDistanceMeters: 1000,
  totalDurationSeconds: 60,
  segments: [{ distanceMeters: 1000, durationSeconds: 60 }],
  path: [
    [127.7, 35.1],
    [127.75, 35.15],
  ],
};
// 좌표를 모르는 곳(skip)은 빠지지만 번호는 차지한다.
const mapDay = (
  { dayIndex, items }: Day,
  over: { skip?: string; route?: RouteResult } = {},
): ItineraryMapDay => ({
  dayIndex,
  route: over.route ?? null,
  points: items.flatMap(({ contentId, title }, index) =>
    contentId === over.skip
      ? []
      : [
          {
            contentId,
            title,
            number: index + 1,
            lat: 35 + contentId.charCodeAt(0) / 1000,
            lng: 127.7,
          },
        ],
  ),
});
const sceneOf = (target: Day, over = {}) =>
  buildDayScene({
    region: "HADONG",
    day: target,
    mapDay: mapDay(target, over),
    places: { a: { imageUrl: "https://example.com/a.jpg", category: "FOOD" } },
    isLoading: false,
  });

describe("buildDayScene", () => {
  it("목록과 같은 번호로 핀을 찍고, 담거나 빼는 버튼은 두지 않는다", () => {
    const { owner, pins } = sceneOf(day(["a", "x", "b"]), { skip: "x" });

    expect(owner).toBe("itinerary");
    expect(pins.map(({ key, number }) => [key, number])).toEqual([
      ["item-a", 1],
      ["item-b", 3],
    ]);
    expect(pins[0]).toMatchObject({
      isViewOnly: true,
      status: "1일차 1번째",
      reason: "10:00 – 11:00",
      content: {
        id: "a",
        name: "장소 a",
        region: "HADONG",
        imageUrl: "https://example.com/a.jpg",
        category: "FOOD",
      },
    });
  });

  it("같은 장소가 두 번 나와도 핀의 key가 겹치지 않는다", () => {
    const twice = day(["a", "b", "a"]);
    twice.items[2].itemId = "item-a-again";

    expect(sceneOf(twice).pins.map((pin) => pin.key)).toEqual([
      "item-a",
      "item-b",
      "item-a-again",
    ]);
  });

  it("순서만 바꾸면 지도를 다시 맞추지 않고, 장소나 날이 바뀌면 맞춘다", () => {
    const keyOf = (target: Day) => sceneOf(target).fit?.key;
    const before = keyOf(day(["a", "b"]));

    expect(keyOf(day(["b", "a"]))).toBe(before);
    expect(keyOf(day(["a", "c"]))).not.toBe(before);
    expect(keyOf(day(["a", "b"], 2))).not.toBe(before);
  });

  it("길을 알면 도로를 따라, 모르면 점선으로 순서대로 잇는다", () => {
    const target = day(["a", "b"]);

    expect(sceneOf(target, { route }).lines).toEqual([
      {
        isRoad: true,
        path: [
          { lat: 35.1, lng: 127.7 },
          { lat: 35.15, lng: 127.75 },
        ],
      },
    ]);
    expect(sceneOf(target).lines).toEqual([
      {
        isRoad: false,
        path: sceneOf(target).pins.map(({ lat, lng }) => ({ lat, lng })),
      },
    ]);
    expect(sceneOf(day(["a"])).lines).toEqual([]);
  });

  it("도로를 따라가는 길만 지도를 맞출 때 함께 본다", () => {
    const target = day(["a", "b"]);
    const { fit, lines } = sceneOf(target, { route });

    expect(fit?.path).toEqual(lines?.[0].path);
    expect(fit?.key).toBe(sceneOf(target).fit?.key);
    // 직선은 핀 사이를 잇기만 해 핀 밖으로 나가지 않는다.
    expect(sceneOf(target).fit?.path).toEqual([]);
  });

  it("위치를 찾는 동안과 빈 날에는 보던 곳을 지킨다", () => {
    const target = day(["a", "b"]);
    const loading = buildDayScene({
      region: "HADONG",
      day: target,
      mapDay: mapDay(target, { skip: "b" }),
      places: {},
      isLoading: true,
    });

    expect(loading.fit).toBeNull();
    expect(loading.lines).toEqual([]);
    expect(sceneOf(day([]))).toMatchObject({ pins: [], fit: null, lines: [] });
  });

  it("저장한 일정이 쓰면 그 화면의 장면으로 만든다", () => {
    const target = day(["a", "b"]);
    const scene = buildDayScene({
      owner: "trip",
      region: "HADONG",
      day: target,
      mapDay: mapDay(target),
      places: {},
      isLoading: false,
    });

    expect(scene.owner).toBe("trip");
  });
});

describe("buildWaitingScene", () => {
  it("만드는 동안에는 담은 곳을 담은 순서의 번호로 보인다", () => {
    const item = (id: string, coord = {}): BasketItem => ({
      content: {
        id,
        name: `장소 ${id}`,
        region: "HADONG",
        imageUrl: null,
        address: "",
        ...coord,
      },
      addedAt: 1,
      priority: null,
      desiredStayMinutes: null,
    });
    const scene = buildWaitingScene(
      [item("a", { latitude: 35.1, longitude: 127.7 }), item("b"), item("c")],
      new Map([["c", { lat: 35.3, lng: 127.9 }]]),
    );

    expect(scene.owner).toBe("itinerary");
    expect(
      scene.pins.map(({ content, number, lat }) => [content.id, number, lat]),
    ).toEqual([
      ["a", 1, 35.1],
      ["c", 3, 35.3],
    ]);
    expect(scene.pins.every((pin) => pin.isViewOnly)).toBe(true);
    expect(scene.fit?.points).toHaveLength(2);
  });
});
