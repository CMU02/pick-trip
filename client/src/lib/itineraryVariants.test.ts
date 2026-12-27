import { describe, expect, it } from "vitest";

import type { BasketItem } from "@/types/basket";
import type {
  Day,
  ItineraryGenerateResponse,
  ItinerarySuggestion,
  ItineraryVariant,
} from "@/types/itinerary";

import {
  activeVariantOf,
  applySuggestion,
  buildLoginPreviewItinerary,
  openSuggestions,
  suggestionKey,
} from "./itineraryVariants";

const day = (dayIndex: number, ids: string[]): Day => ({
  dayId: `day-${dayIndex}`,
  dayIndex,
  items: ids.map((id, order) => ({
    itemId: `item-${id}`,
    contentId: id,
    title: id,
    order,
    reason: "",
    pinned: false,
    startTime: `${10 + order}:00`,
    endTime: `${11 + order}:00`,
  })),
});

const suggestion = (
  rest: Partial<ItinerarySuggestion> = {},
): ItinerarySuggestion => ({
  type: "CONGESTION_REORDER",
  message: "a가 붐벼요. b를 먼저 가 보세요.",
  dayIndex: 1,
  contentId: "a",
  swapWithContentId: "b",
  ...rest,
});

const variant = (label: string): ItineraryVariant => ({
  label,
  travelMode: "CAR",
  title: label,
  days: [day(1, [label])],
  adjustments: [],
  metrics: {
    totalTravelMinutes: null,
    totalWalkingMinutes: null,
    totalTransitCost: null,
    placeCount: null,
    unavailableReasons: {},
  },
});

const response = (variants: ItineraryVariant[]): ItineraryGenerateResponse => ({
  title: "하동 여행",
  region: "HADONG",
  travelDate: "2026-08-01",
  duration: 0,
  days: [day(1, ["a"])],
  adjustments: ["조정"],
  variants,
  suggestions: [],
});

describe("activeVariantOf", () => {
  const car = variant("자동차");
  const transit = variant("대중교통");

  it.each([
    [0, car],
    [1, transit],
    [5, transit],
    [-1, car],
  ])("%i번을 고르면 범위 안의 안을 준다", (index, expected) => {
    expect(activeVariantOf(response([car, transit]), index)).toBe(expected);
  });

  it("안이 하나도 없으면 최상위 일정을 안으로 삼는다", () => {
    const data = response([]);

    expect(activeVariantOf(data, 0)).toMatchObject({
      title: "하동 여행",
      days: data.days,
      adjustments: ["조정"],
    });
  });
});

describe("순서 바꾸기 제안", () => {
  it("받아들이면 그날의 두 곳만 자리를 바꾸고 시각을 다시 잇는다", () => {
    const days = [day(1, ["a", "c", "b"]), day(2, ["a", "b"])];

    const next = applySuggestion(days, suggestion());

    expect(
      next[0].items.map((item) => [item.contentId, item.startTime]),
    ).toEqual([
      ["b", "10:00"],
      ["c", "11:00"],
      ["a", "12:00"],
    ]);
    expect(next[1]).toBe(days[1]);
  });

  it("바꿀 상대가 없는 제안은 순서를 건드리지 않는다", () => {
    const days = [day(1, ["a", "b"])];

    expect(applySuggestion(days, suggestion({ swapWithContentId: null }))).toBe(
      days,
    );
  });

  it("닫지 않았고 그날에 두 곳이 모두 있는 제안만 남긴다", () => {
    const open = suggestion();
    const closed = suggestion({ contentId: "b", swapWithContentId: "a" });
    const all = [
      open,
      closed,
      suggestion({ dayIndex: 2 }),
      suggestion({ swapWithContentId: "gone" }),
      suggestion({ swapWithContentId: null }),
    ];

    expect(
      openSuggestions([day(1, ["a", "b"]), day(2, ["a"])], all, [
        suggestionKey(closed),
      ]),
    ).toEqual([open]);
  });
});

describe("buildLoginPreviewItinerary", () => {
  const item = (id: string, rest: Partial<BasketItem> = {}): BasketItem => ({
    content: { id, name: id, region: "HADONG", imageUrl: null, address: "" },
    addedAt: 1,
    priority: null,
    desiredStayMinutes: null,
    ...rest,
  });
  const items = [item("a", { priority: "MUST" }), item("b"), item("c")];

  it("담은 순서대로 날마다 나눠 놓고 꼭 가기는 고정한다", () => {
    const data = buildLoginPreviewItinerary(items, "HADONG", "2026-08-01", 1);

    expect(data).toMatchObject({
      region: "HADONG",
      travelDate: "2026-08-01",
      duration: 1,
      suggestions: [],
    });
    expect(
      data.days.map((d) => [d.dayIndex, d.items.map((i) => i.contentId)]),
    ).toEqual([
      [1, ["a", "b"]],
      [2, ["c"]],
    ]);
    expect(data.days[0].items.map((i) => i.pinned)).toEqual([true, false]);
    expect(data.variants).toHaveLength(1);
    expect(data.variants[0].days).toBe(data.days);
  });

  it.each([
    [1, 0, [1]],
    [2, 2, [1, 1, 0]],
    [4, 2, [2, 1, 1]],
    [5, 1, [3, 2]],
    [7, 2, [3, 2, 2]],
    [20, 2, [7, 7, 6]],
  ])("%i곳을 %i박에 순서를 지켜 고르게 나눈다", (count, nights, sizes) => {
    const ids = Array.from({ length: count }, (_, i) => String(i));
    const { days } = buildLoginPreviewItinerary(
      ids.map((id) => item(id)),
      "HADONG",
      "2026-08-01",
      nights,
    );

    expect(days.map((d) => d.items.length)).toEqual(sizes);
    expect(days.flatMap((d) => d.items.map((i) => i.contentId))).toEqual(ids);
  });

  it("머무는 시간은 정한 값, 장소의 기본값, 1시간 순으로 바구니와 같게 쓴다", () => {
    const withDefault = (id: string, minutes: number, rest = {}) => {
      const { content } = item(id);
      return item(id, {
        content: { ...content, defaultStayMinutes: minutes },
        ...rest,
      });
    };
    const { days } = buildLoginPreviewItinerary(
      [
        withDefault("a", 120, { desiredStayMinutes: 40 }),
        withDefault("b", 120),
        item("c"),
      ],
      "HADONG",
      "2026-08-01",
      0,
      ["09:30"],
    );

    expect(days[0].items.map((i) => [i.startTime, i.endTime])).toEqual([
      ["09:30", "10:10"],
      ["10:25", "12:25"],
      ["12:40", "13:40"],
    ]);
  });

  it("출발 시각을 정했을 때만 시각을 붙인다", () => {
    const timeOf = (times?: (string | null)[]) =>
      buildLoginPreviewItinerary(items, "HADONG", "2026-08-01", 0, times)
        .days[0].items[0].startTime;

    expect(timeOf()).toBeUndefined();
    expect(timeOf(["10:30"])).toBe("10:30");
  });
});
