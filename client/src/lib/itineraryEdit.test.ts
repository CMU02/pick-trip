import { describe, expect, it } from "vitest";

import type { Content } from "@/types/content";
import type { Day, Item } from "@/types/itinerary";

import {
  addItem,
  clippedStays,
  moveItem,
  reflowDay,
  removeItem,
  replaceItem,
  swapItems,
  togglePinned,
  withEmptyDays,
} from "./itineraryEdit";

const item = (
  id: string,
  startTime: string | null,
  endTime: string | null,
  over: Partial<Item> = {},
): Item => ({
  itemId: `i-${id}`,
  contentId: id,
  title: id,
  order: 0,
  reason: `r-${id}`,
  pinned: false,
  startTime,
  endTime,
  ...over,
});
const day = (
  dayIndex: number,
  items: Item[],
  over: Partial<Day> = {},
): Day => ({
  dayId: `d${dayIndex}`,
  dayIndex,
  items,
  ...over,
});
const content = (id: string): Content => ({
  id,
  name: `이름 ${id}`,
  region: "HADONG",
  imageUrl: null,
  address: "",
});
const makeDays = (): Day[] => [
  day(1, [item("a", "10:00", "12:00"), item("b", "12:00", "14:00")]),
  day(2, [item("c", "10:00", "12:00")]),
];
const timeline = (d: Day) =>
  d.items.map((i) => `${i.contentId} ${i.startTime}-${i.endTime}`);

describe("reflowDay", () => {
  it("첫 장소를 뒤로 옮겨도 그날 첫 시각에서 시작하고 머무는 시간은 그대로다", () => {
    const before = day(1, [
      item("a", "07:00", "07:30"),
      item("b", "07:50", "09:50"),
    ]);
    const [a, b] = before.items;
    const next = reflowDay(before, [b, a]);
    expect(timeline(next)).toEqual(["b 07:00-09:00", "a 09:00-09:30"]);
    expect(next.items.map((i) => i.order)).toEqual([0, 1]);
    expect(timeline(before)).toEqual(["a 07:00-07:30", "b 07:50-09:50"]);
  });

  it("시각이 없던 날은 09:00부터 60분씩 잇는다", () => {
    const before = day(1, [item("a", null, null), item("b", null, null)]);
    expect(timeline(reflowDay(before, before.items))).toEqual([
      "a 09:00-10:00",
      "b 10:00-11:00",
    ]);
  });

  it("시각이 빈 곳이 뒤에만 있으면 그 앞은 그대로 두고 이어 매긴다", () => {
    const before = day(1, [
      item("a", "10:00", "11:00"),
      item("b", "11:30", "12:30"),
      item("c", null, null),
    ]);
    const next = reflowDay(before, [...before.items, item("d", null, null)]);
    expect(timeline(next)).toEqual([
      "a 10:00-11:00",
      "b 11:30-12:30",
      "c 12:30-13:30",
      "d 13:30-14:30",
    ]);
    expect(next.items.map((i) => Boolean(i.excludesTravel))).toEqual([
      false,
      false,
      true,
      true,
    ]);
  });

  it("앞 장소에 끝나는 시각이 없어도 되감기지 않는다", () => {
    const before = day(1, [
      item("a", "10:00", null),
      item("b", "11:00", "12:00"),
    ]);
    expect(timeline(reflowDay(before, [before.items[0]]))).toEqual([
      "a 10:00-11:00",
    ]);
  });

  it("자정을 넘기면 23:59에서 멈춘다", () => {
    const before = day(1, [item("a", "21:00", "23:00")]);
    const added = [
      ...before.items,
      item("b", "09:00", "11:00"),
      item("c", null, null),
    ];
    expect(timeline(reflowDay(before, added))).toEqual([
      "a 21:00-23:00",
      "b 23:00-23:59",
      "c 23:59-23:59",
    ]);
  });

  it("맞지 않게 된 이동 합계와 구간, 하루 안내를 비운다", () => {
    const before = day(
      1,
      [
        item("a", "09:00", "10:00", {
          elevationGainMeters: 30,
          inclinePenaltyMinutes: 4,
        }),
      ],
      {
        date: "2027-01-09",
        totalTravelMinutes: 40,
        totalTravelKm: 12,
        dayNotes: ["일정이 21:00을 넘깁니다."],
      },
    );
    const next = reflowDay(before, [item("b", null, null), ...before.items]);
    expect(next).toMatchObject({
      dayId: "d1",
      date: "2027-01-09",
      totalTravelMinutes: null,
      totalTravelKm: null,
    });
    expect(next.dayNotes).toBeUndefined();
    expect(next.items[1].elevationGainMeters).toBeUndefined();
    expect(next.items[1].inclinePenaltyMinutes).toBeUndefined();
  });
});

describe("편집 뒤 장소별 메모", () => {
  const closed = "방문 예정일이 휴무일입니다.";
  const waiting = "개장 전 도착이라 12:00까지 대기가 필요합니다.";
  const overtime = "운영시간(~14:00)을 넘겨 관람이 어려울 수 있습니다.";
  const makeNoted = (): Day[] => [
    day(1, [
      item("a", "10:00", "12:00", { notes: [closed] }),
      item("b", "12:00", "14:00", { notes: [closed, waiting, overtime] }),
    ]),
    day(2, [item("c", "10:00", "12:00", { notes: [waiting] })]),
  ];
  const notesOf = (days: Day[], id: string) =>
    days.flatMap((d) => d.items).find((i) => i.contentId === id)?.notes;

  it.each([
    ["순서 옮기기", () => moveItem(makeNoted(), "d1", "i-b", "up")],
    ["순서 맞바꾸기", () => swapItems(makeNoted(), 1, "a", "b")],
    ["앞 장소 빼기", () => removeItem(makeNoted(), "d1", "i-a")],
  ])("%s로 시각이 바뀌면 시각을 말하는 메모만 지운다", (_, edit) => {
    expect(notesOf(edit(), "b")).toEqual([closed]);
  });

  it("시각이 그대로인 장소의 메모는 남긴다", () => {
    const result = addItem(makeNoted(), "d1", content("d"), "new");
    expect(notesOf(result, "b")).toEqual([closed, waiting, overtime]);
    expect(notesOf(result, "c")).toEqual([waiting]);
  });
});

describe("moveItem", () => {
  it("같은 날 안에서 옮기고 다른 날은 건드리지 않는다", () => {
    const days = makeDays();
    const next = moveItem(days, "d1", "i-b", "up");
    expect(timeline(next[0])).toEqual(["b 10:00-12:00", "a 12:00-14:00"]);
    expect(next[1]).toBe(days[1]);
    expect(moveItem(days, "d1", "i-a", "down")[0]).toEqual(next[0]);
  });

  it("더 갈 곳이 없으면 시각도 이동 합계도 그대로다", () => {
    const days = [{ ...makeDays()[0], totalTravelMinutes: 30 }];
    expect(moveItem(days, "d1", "i-a", "up")).toEqual(days);
    expect(moveItem(days, "d1", "i-b", "down")).toEqual(days);
    expect(moveItem(days, "d1", "i-z", "up")).toEqual(days);
  });
});

describe("swapItems", () => {
  it("일차가 같은 날의 두 곳을 맞바꾼다", () => {
    expect(timeline(swapItems(makeDays(), 1, "a", "b")[0])).toEqual([
      "b 10:00-12:00",
      "a 12:00-14:00",
    ]);
  });

  it("그날에 없는 곳이면 그대로다", () => {
    const days = makeDays();
    expect(swapItems(days, 1, "a", "c")).toEqual(days);
    expect(swapItems(days, 3, "a", "b")).toEqual(days);
  });
});

describe("removeItem", () => {
  it("뺀 자리를 그날 첫 시각부터 다시 채운다", () => {
    expect(timeline(removeItem(makeDays(), "d1", "i-a")[0])).toEqual([
      "b 10:00-12:00",
    ]);
  });

  it("그날의 모든 장소를 빼도 날은 남는다", () => {
    const next = removeItem(makeDays(), "d2", "i-c");
    expect(next).toHaveLength(2);
    expect(next[1]).toMatchObject({ dayId: "d2", dayIndex: 2, items: [] });
  });
});

describe("togglePinned", () => {
  it("고정만 바꾸고 시각과 이동 합계는 지킨다", () => {
    const days = [{ ...makeDays()[0], totalTravelMinutes: 30 }];
    const next = togglePinned(days, "d1", "i-b");
    expect(next[0].items[1].pinned).toBe(true);
    expect(togglePinned(next, "d1", "i-b")).toEqual(days);
    expect(next[0].totalTravelMinutes).toBe(30);
  });
});

describe("replaceItem", () => {
  it("고정과 자리, 머무는 시간은 잇고 앞 장소의 설명은 버린다", () => {
    const days = [
      day(1, [
        item("a", "10:00", "12:00", {
          pinned: true,
          addedByAi: true,
          notes: ["방문 예정일이 휴무일입니다."],
        }),
        item("b", "12:00", "13:00"),
      ]),
    ];
    const [next] = replaceItem(days, "d1", "i-a", content("x"));
    expect(timeline(next)).toEqual(["x 10:00-12:00", "b 12:00-13:00"]);
    expect(next.items[0]).toMatchObject({
      itemId: "i-a",
      title: "이름 x",
      pinned: true,
      reason: "",
    });
    expect(next.items[0].notes).toBeUndefined();
    expect(next.items[0].addedByAi).toBeUndefined();
  });
});

describe("addItem", () => {
  it("그날 맨 뒤에 60분으로 더한다", () => {
    const next = addItem(makeDays(), "d1", content("d"), "new");
    expect(timeline(next[0]).at(-1)).toBe("d 14:00-15:00");
    expect(next[0].items.at(-1)).toMatchObject({
      itemId: "new",
      title: "이름 d",
      order: 2,
      pinned: false,
    });
  });

  it("빈 날에 더하면 09:00에 시작한다", () => {
    const next = addItem([day(1, [])], "d1", content("d"), "new");
    expect(timeline(next[0])).toEqual(["d 09:00-10:00"]);
  });
});

describe("withEmptyDays", () => {
  it("가운데와 끝의 빈 날을 채운다", () => {
    const days = [makeDays()[0], day(3, [item("c", "10:00", "12:00")])];
    const next = withEmptyDays(days, 3);
    expect(next.map((d) => [d.dayIndex, d.items.length])).toEqual([
      [1, 2],
      [2, 0],
      [3, 1],
      [4, 0],
    ]);
    expect(next[0]).toBe(days[0]);
    expect(new Set(next.map((d) => d.dayId)).size).toBe(4);
  });

  it("박 수를 모르면 그대로이고, 박 수를 넘는 날도 버리지 않는다", () => {
    const days = makeDays();
    expect(withEmptyDays(days, null)).toEqual(days);
    expect(withEmptyDays(days, 0)).toEqual(days);
  });
});

describe("clippedStays", () => {
  const lost = (start: string, end: string, wanted: number) =>
    clippedStays([day(1, [item("a", start, end)])], { a: wanted });

  it("23:59에서 잘려 정한 시간보다 짧은 곳만 고른다", () => {
    expect(lost("21:00", "23:59", 240)).toEqual([
      { title: "a", lostMinutes: 61 },
    ]);
    expect(lost("23:59", "23:59", 60)).toEqual([
      { title: "a", lostMinutes: 60 },
    ]);
    expect(lost("09:00", "10:00", 60)).toEqual([]);
    expect(lost("09:00", "10:00", 120)).toEqual([]);
    expect(lost("22:59", "23:59", 60)).toEqual([]);
  });

  it("시간을 정하지 않은 곳은 세지 않는다", () => {
    expect(clippedStays([day(1, [item("a", "23:00", "23:59")])], {})).toEqual(
      [],
    );
  });
});
