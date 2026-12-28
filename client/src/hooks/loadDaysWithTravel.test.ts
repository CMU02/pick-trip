import { QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getContentById } from "@/services/contentService";
import { getDirections } from "@/services/directionsService";
import type { ContentDetail } from "@/types/content";
import type { Day } from "@/types/itinerary";
import type { RouteResult } from "@/types/map";

import { loadDaysWithTravel, ROUTE_WAIT_MS } from "./loadDaysWithTravel";

vi.mock("@/services/contentService", () => ({ getContentById: vi.fn() }));
vi.mock("@/services/directionsService", () => ({ getDirections: vi.fn() }));

const route: RouteResult = {
  totalDistanceMeters: 5000,
  totalDurationSeconds: 600,
  segments: [{ distanceMeters: 5000, durationSeconds: 600 }],
  path: [],
};
const makeDay = (dayIndex: number, isEdited: boolean): Day => ({
  dayId: `d${dayIndex}`,
  dayIndex,
  totalTravelMinutes: isEdited ? null : 30,
  totalTravelKm: isEdited ? null : 12,
  items: ["a", "b"].map((id, i) => ({
    itemId: `i-${id}`,
    contentId: id,
    title: id,
    order: i,
    reason: "",
    pinned: false,
    startTime: `1${i}:00`,
    endTime: `1${i + 1}:00`,
    ...(isEdited && { excludesTravel: true }),
  })),
});
const starts = (days: Day[]) =>
  days.map((day) => day.items.map((item) => item.startTime));

describe("loadDaysWithTravel", () => {
  let client: QueryClient;

  beforeEach(() => {
    client = new QueryClient();
    vi.mocked(getContentById)
      .mockReset()
      .mockImplementation(
        async (id) =>
          ({
            id,
            latitude: id === "a" ? 35.1 : 35.2,
            longitude: 127.7,
          }) as unknown as ContentDetail,
      );
    vi.mocked(getDirections).mockReset().mockResolvedValue(route);
  });

  afterEach(() => vi.useRealTimers());

  it("고친 날만 길을 찾아 이동 시간을 넣는다", async () => {
    const kept = makeDay(1, false);
    const days = await loadDaysWithTravel(client, [kept, makeDay(2, true)]);
    expect(days[0]).toBe(kept);
    expect(starts(days)[1]).toEqual(["10:00", "11:10"]);
    expect(days[1].totalTravelMinutes).toBe(10);
    expect(getDirections).toHaveBeenCalledTimes(1);
  });

  it("길을 찾지 못하면 이동 시간 없이 준다", async () => {
    vi.mocked(getDirections).mockRejectedValue(new Error("실패"));
    const days = await loadDaysWithTravel(client, [makeDay(1, true)]);
    expect(starts(days)).toEqual([["10:00", "11:00"]]);
    expect(days[0].totalTravelMinutes).toBeNull();
  });

  it("화면에서 찾지 못한 길은 저장할 때 한 번 더 찾는다", async () => {
    vi.mocked(getDirections).mockResolvedValueOnce(null);
    await loadDaysWithTravel(client, [makeDay(1, true)]);
    const days = await loadDaysWithTravel(client, [makeDay(1, true)]);
    expect(starts(days)).toEqual([["10:00", "11:10"]]);
    await loadDaysWithTravel(client, [makeDay(1, true)]);
    expect(getDirections).toHaveBeenCalledTimes(2);
  });

  it("길이 늦으면 정한 시간까지만 기다린다", async () => {
    vi.useFakeTimers();
    vi.mocked(getDirections).mockReturnValue(new Promise(() => {}));
    let days: Day[] | null = null;
    void loadDaysWithTravel(client, [makeDay(1, true)]).then((result) => {
      days = result;
    });
    await vi.advanceTimersByTimeAsync(ROUTE_WAIT_MS - 1);
    expect(days).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(starts(days ?? [])).toEqual([["10:00", "11:00"]]);
  });
});
