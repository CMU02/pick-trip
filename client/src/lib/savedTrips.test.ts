import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ItinerarySummary } from "@/types/itinerary";
import {
  formatTripDates,
  formatTripLine,
  splitTrips,
  tripBadge,
} from "./savedTrips";

const TODAY = "2027-01-15";

const trip = (over: Partial<ItinerarySummary> = {}): ItinerarySummary => ({
  itineraryId: "trip-1",
  title: "영주 여행",
  region: "YEONGJU",
  travelDate: "2027-01-16",
  duration: 1,
  lastModifiedAt: "2027-01-01T00:00:00",
  ...over,
});

describe("tripBadge", () => {
  it.each([
    ["하루 전", "2027-01-16", 1, { label: "D-1", isPast: false }],
    [
      "해와 달이 바뀌는 앞날",
      "2027-03-01",
      0,
      { label: "D-45", isPast: false },
    ],
    ["출발일", "2027-01-15", 2, { label: "D-DAY", isPast: false }],
    [
      "2박 여행의 둘째 날",
      "2027-01-14",
      2,
      { label: "여행 중", isPast: false },
    ],
    ["2박 여행의 끝날", "2027-01-13", 2, { label: "여행 중", isPast: false }],
    ["끝난 다음 날", "2027-01-12", 2, { label: "지난 여행", isPast: true }],
    ["어제 당일치기", "2027-01-14", 0, { label: "지난 여행", isPast: true }],
    ["날짜 없음", null, 1, null],
  ])("%s", (_, travelDate, duration, expected) => {
    expect(tripBadge({ travelDate, duration }, TODAY)).toEqual(expected);
  });
});

describe("splitTrips", () => {
  const ids = (trips: ItinerarySummary[]) => trips.map((t) => t.itineraryId);

  it("다가오는 쪽은 이른 차례로 날짜 없는 것을 맨 뒤에, 지난 쪽은 늦은 차례로 둔다", () => {
    const { upcoming, past } = splitTrips(
      [
        trip({ itineraryId: "날짜 없음", travelDate: null }),
        trip({ itineraryId: "먼 앞날", travelDate: "2027-05-01" }),
        trip({ itineraryId: "오래전", travelDate: "2025-03-01" }),
        trip({ itineraryId: "여행 중", travelDate: "2027-01-14" }),
        trip({ itineraryId: "얼마 전", travelDate: "2027-01-02" }),
        trip({ itineraryId: "내일", travelDate: "2027-01-16" }),
      ],
      TODAY,
    );

    expect(ids(upcoming)).toEqual(["여행 중", "내일", "먼 앞날", "날짜 없음"]);
    expect(ids(past)).toEqual(["얼마 전", "오래전"]);
  });

  it("같은 날이면 받은 차례를 지키고, 받은 목록은 바꾸지 않는다", () => {
    const trips = ["b", "a", "c"].flatMap((id) => [
      trip({ itineraryId: `앞 ${id}` }),
      trip({ itineraryId: `뒤 ${id}`, travelDate: "2026-12-01" }),
    ]);
    const before = [...trips];

    const { upcoming, past } = splitTrips(trips, TODAY);

    expect(ids(upcoming)).toEqual(["앞 b", "앞 a", "앞 c"]);
    expect(ids(past)).toEqual(["뒤 b", "뒤 a", "뒤 c"]);
    expect(trips).toEqual(before);
  });
});

describe("formatTripDates", () => {
  it.each([
    ["1박 2일", "2027-01-16", 1, "1월 16일(토)~17일(일)"],
    ["달이 바뀔 때", "2027-01-31", 1, "1월 31일(일)~2월 1일(월)"],
    ["당일치기", "2027-01-09", 0, "1월 9일(토)"],
    ["지난해", "2025-01-16", 1, "1월 16일(목)~17일(금)"],
    ["날짜 없음", null, 1, null],
  ])("%s", (_, travelDate, nights, expected) => {
    expect(formatTripDates(travelDate, nights)).toBe(expected);
  });
});

describe("formatTripLine", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date(2027, 0, 15, 12) });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    ["올해", {}, "영주 · 1월 16일(토)~17일(일) · 1박 2일"],
    [
      "지난해 이전",
      { travelDate: "2025-01-16" },
      "영주 · 2025년 1월 16일(목)~17일(금) · 1박 2일",
    ],
    [
      "당일치기",
      { travelDate: "2027-01-09", duration: 0 },
      "영주 · 1월 9일(토) · 당일치기",
    ],
    ["날짜 없음", { travelDate: null }, "영주 · 1박 2일"],
  ])("%s", (_, over, expected) => {
    expect(formatTripLine(trip(over))).toBe(expected);
  });
});
