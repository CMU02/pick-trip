import { describe, expect, it } from "vitest";

import type { Day } from "@/types/itinerary";
import type { ItineraryMapDay } from "@/types/map";

import { formatTripTravel } from "./itinerarySummary";

const makeDay = (dayIndex: number, over: Partial<Day> = {}): Day => ({
  dayId: `d${dayIndex}`,
  dayIndex,
  totalTravelMinutes: 50,
  totalTravelKm: 31,
  items: ["a", "b"].map((id, order) => ({
    itemId: `${id}${dayIndex}`,
    contentId: `${id}${dayIndex}`,
    title: id,
    order,
    reason: "",
    pinned: false,
    startTime: ["11:00", "12:50"][order],
    endTime: ["12:00", "13:50"][order],
  })),
  ...over,
});
const edited = (dayIndex: number) => {
  const day = makeDay(dayIndex, {
    totalTravelMinutes: null,
    totalTravelKm: null,
  });
  const [first, second] = day.items;
  return {
    ...day,
    items: [
      first,
      {
        ...second,
        startTime: "12:00",
        endTime: "13:00",
        excludesTravel: true,
      },
    ],
  };
};
const mapDay = (dayIndex: number, minutes: number | null): ItineraryMapDay => ({
  dayIndex,
  points: ["a", "b"].map((id, i) => ({
    contentId: `${id}${dayIndex}`,
    title: id,
    number: i + 1,
    lat: 35 + i / 10,
    lng: 127,
  })),
  route:
    minutes === null
      ? null
      : {
          totalDistanceMeters: 30_000,
          totalDurationSeconds: minutes * 60,
          segments: [{ distanceMeters: 30_000, durationSeconds: minutes * 60 }],
          path: [],
        },
});

describe("formatTripTravel", () => {
  it("고치지 않은 날은 서버 시간, 고친 날은 길찾기 시간으로 더한다", () => {
    expect(
      formatTripTravel(
        [makeDay(1), edited(2)],
        [mapDay(1, 55), mapDay(2, 20)],
        "CAR",
      ),
    ).toBe("차량 이동 1시간 10분 · 60km");
  });

  it("길을 못 찾은 날은 서버 거리로 더한다", () => {
    expect(
      formatTripTravel(
        [makeDay(1), makeDay(2)],
        [mapDay(1, 55), mapDay(2, null)],
        "CAR",
      ),
    ).toBe("차량 이동 1시간 40분 · 61km");
  });

  it("고친 날의 길을 모르면 나머지만 더해 적지 않는다", () => {
    expect(
      formatTripTravel(
        [makeDay(1), edited(2)],
        [mapDay(1, 55), mapDay(2, null)],
        "CAR",
      ),
    ).toBe("");
  });

  it("대중교통은 길이 있어도 서버 값만 더한다", () => {
    expect(
      formatTripTravel(
        [makeDay(1), makeDay(2)],
        [mapDay(1, 55), mapDay(2, 55)],
        "TRANSIT",
      ),
    ).toBe("대중교통 이동 1시간 40분 · 62km");
  });
});
