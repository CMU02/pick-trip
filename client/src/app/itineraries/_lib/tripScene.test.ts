import { describe, expect, it } from "vitest";

import type { Day, ItinerarySummary } from "@/types/itinerary";
import type { ItineraryMapData, RouteResult } from "@/types/map";
import { buildTripScene } from "./tripScene";

const summary: ItinerarySummary = {
  itineraryId: "trip-1",
  title: "영주 1박 2일",
  region: "YEONGJU",
  travelDate: "2027-01-16",
  duration: 1,
  lastModifiedAt: "2026-12-01T00:00:00",
};
const day = (dayIndex: number, ids: string[]): Day => ({
  dayId: `day-${dayIndex}`,
  dayIndex,
  items: ids.map((contentId, index) => ({
    itemId: `item-${dayIndex}-${contentId}`,
    contentId,
    title: `장소 ${contentId}`,
    order: index + 1,
    reason: "",
    pinned: false,
  })),
});
const route: RouteResult = {
  totalDistanceMeters: 1000,
  totalDurationSeconds: 60,
  segments: [{ distanceMeters: 1000, durationSeconds: 60 }],
  path: [
    [128.6, 36.8],
    [128.7, 36.9],
  ],
};
const latOf = (id: string) => 36 + id.charCodeAt(0) / 1000;

/** skip은 좌표를 모르는 곳, roads는 길을 찾은 날. */
const mapDataOf = (
  days: Day[],
  { skip = [], roads = [] }: { skip?: string[]; roads?: number[] } = {},
): ItineraryMapData => ({
  status: "ready",
  days: days.map(({ dayIndex, items }) => ({
    dayIndex,
    route: roads.includes(dayIndex) ? route : null,
    points: items.flatMap(({ contentId, title }, index) =>
      skip.includes(contentId)
        ? []
        : [
            {
              contentId,
              title,
              number: index + 1,
              lat: latOf(contentId),
              lng: 128.6,
            },
          ],
    ),
  })),
});
const sceneOf = (
  days: Day[],
  over?: Parameters<typeof mapDataOf>[1],
  trip = summary,
) =>
  buildTripScene({
    summary: trip,
    days,
    mapData: mapDataOf(days, over),
    places: { a: { imageUrl: "https://example.com/a.jpg", category: "FOOD" } },
  });

const TWO_DAYS = [day(1, ["a", "b"]), day(2, ["c", "d"])];
const numbers = (scene: ReturnType<typeof sceneOf>) =>
  scene.pins.map(({ key, number }) => [key, number]);

describe("buildTripScene", () => {
  it("1박 2일이면 번호를 1부터 4까지 잇고, 길은 날마다 한 갈래다", () => {
    const scene = sceneOf(TWO_DAYS, { roads: [1] });

    expect(scene.owner).toBe("saved");
    expect(numbers(scene)).toEqual([
      ["item-1-a", 1],
      ["item-1-b", 2],
      ["item-2-c", 3],
      ["item-2-d", 4],
    ]);
    expect(scene.lines).toEqual([
      {
        isRoad: true,
        path: [
          { lat: 36.8, lng: 128.6 },
          { lat: 36.9, lng: 128.7 },
        ],
      },
      {
        isRoad: false,
        path: [
          { lat: latOf("c"), lng: 128.6 },
          { lat: latOf("d"), lng: 128.6 },
        ],
      },
    ]);
    expect(scene.fit?.points).toHaveLength(4);
  });

  it("좌표를 모르는 곳은 빼지만 번호는 차지한다", () => {
    const scene = sceneOf(TWO_DAYS, { skip: ["b", "c"] });

    expect(numbers(scene)).toEqual([
      ["item-1-a", 1],
      ["item-2-d", 4],
    ]);
    expect(scene.lines).toEqual([]);
  });

  it("핀은 보기만 하고, 읽는 번호도 보이는 번호와 같다", () => {
    const { pins } = sceneOf(TWO_DAYS);

    expect(pins[0]).toMatchObject({
      isViewOnly: true,
      status: "일정 1번째",
      content: {
        id: "a",
        region: "YEONGJU",
        imageUrl: "https://example.com/a.jpg",
        category: "FOOD",
      },
    });
    expect(pins[3].status).toBe("일정 4번째");
  });

  it("일정이나 장소가 다르면 지도를 다시 맞추고, 길만 찾았으면 그대로 둔다", () => {
    const key = sceneOf(TWO_DAYS).fit?.key;

    expect(sceneOf(TWO_DAYS, { roads: [1, 2] }).fit?.key).toBe(key);
    expect(
      sceneOf(TWO_DAYS, {}, { ...summary, itineraryId: "trip-2" }).fit?.key,
    ).not.toBe(key);
    expect(sceneOf([day(1, ["a", "b"]), day(2, ["c", "e"])]).fit?.key).not.toBe(
      key,
    );
  });

  it("찾은 날의 길은 모두 지도를 맞출 때 함께 본다", () => {
    const path = [
      { lat: 36.8, lng: 128.6 },
      { lat: 36.9, lng: 128.7 },
    ];

    expect(sceneOf(TWO_DAYS).fit?.path).toEqual([]);
    expect(sceneOf(TWO_DAYS, { roads: [1] }).fit?.path).toEqual(path);
    expect(sceneOf(TWO_DAYS, { roads: [1, 2] }).fit?.path).toEqual([
      ...path,
      ...path,
    ]);
  });

  it("보일 곳이 하나도 없으면 맞출 곳도 없다", () => {
    const scene = sceneOf([day(1, ["a"])], { skip: ["a"] });

    expect(scene).toMatchObject({ pins: [], lines: [], fit: null });
  });
});
