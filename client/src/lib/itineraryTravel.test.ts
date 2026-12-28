import { describe, expect, it } from "vitest";

import type { Day, Item } from "@/types/itinerary";
import type { ItineraryMapDay } from "@/types/map";

import { moveItem, removeItem } from "./itineraryEdit";
import { hasUnknownTravel, markStayOnly, withTravel } from "./itineraryTravel";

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
  reason: "",
  pinned: false,
  startTime,
  endTime,
  ...over,
});
const makeDay = (items: Item[], over: Partial<Day> = {}): Day => ({
  dayId: "d1",
  dayIndex: 1,
  items,
  totalTravelMinutes: 30,
  totalTravelKm: 12,
  ...over,
});
// 서버가 준 날. a와 b, b와 c 사이의 이동이 들어 있다.
const serverDay = () =>
  makeDay([
    item("a", "09:00", "10:00"),
    item("b", "10:20", "12:20"),
    item("c", "12:30", "13:00"),
  ]);
// 장소와 그 앞 장소에서 오는 시간(분). undefined면 좌표를 모르는 곳이다.
const mapOf = (
  ids: string[],
  minutes: number[] | null,
  missing: string[] = [],
): ItineraryMapDay => {
  const points = ids.flatMap((contentId, index) =>
    missing.includes(contentId)
      ? []
      : [{ contentId, title: contentId, number: index + 1, lat: 35, lng: 127 }],
  );
  return {
    dayIndex: 1,
    points,
    route: minutes && {
      totalDistanceMeters: minutes.length * 1000,
      totalDurationSeconds: minutes.reduce((sum, m) => sum + m * 60, 0),
      segments: minutes.map((m) => ({
        distanceMeters: 1000,
        durationSeconds: m * 60,
      })),
      path: [],
    },
  };
};
const timeline = (day: Day) =>
  day.items.map((i) => `${i.contentId} ${i.startTime}-${i.endTime}`);

describe("withTravel", () => {
  it("고치지 않은 날은 이동 시간을 알아도 그대로다", () => {
    const day = serverDay();
    expect(withTravel(day, mapOf(["a", "b", "c"], [5, 5]))).toBe(day);
  });

  it("순서를 바꾸면 새 순서의 이동 시간을 넣고 합계도 채운다", () => {
    const [day] = moveItem([serverDay()], "d1", "i-a", "down");
    const timed = withTravel(day, mapOf(["b", "a", "c"], [49, 10]));
    expect(timeline(timed)).toEqual([
      "b 09:00-11:00",
      "a 11:49-12:49",
      "c 12:59-13:29",
    ]);
    expect(timed).toMatchObject({ totalTravelMinutes: 59, totalTravelKm: 2 });
  });

  it("바뀐 곳 앞의 시각은 서버가 준 그대로 두고, 그 뒤에만 이동 시간을 넣는다", () => {
    const [day] = moveItem([serverDay()], "d1", "i-b", "down");
    const timed = withTravel(day, mapOf(["a", "c", "b"], [7, 11]));
    expect(timeline(timed)).toEqual([
      "a 09:00-10:00",
      "c 10:07-10:37",
      "b 10:48-12:48",
    ]);
  });

  it("장소를 빼면 이어진 구간의 이동 시간을 넣는다", () => {
    const [day] = removeItem([serverDay()], "d1", "i-b");
    expect(timeline(withTravel(day, mapOf(["a", "c"], [15])))).toEqual([
      "a 09:00-10:00",
      "c 10:15-10:45",
    ]);
  });

  it("모르는 구간은 0분으로 두고 합계를 채우지 않는다", () => {
    const [day] = moveItem([serverDay()], "d1", "i-a", "down");
    const stayOnly = ["b 09:00-11:00", "a 11:00-12:00", "c 12:00-12:30"];
    for (const mapDay of [undefined, mapOf(["b", "a", "c"], null)]) {
      const timed = withTravel(day, mapDay);
      expect(timeline(timed)).toEqual(stayOnly);
      expect(timed.totalTravelMinutes).toBeNull();
    }
    // a의 좌표를 몰라 b와 c 사이의 길만 안다.
    const partial = withTravel(day, mapOf(["b", "a", "c"], [30], ["a"]));
    expect(timeline(partial)).toEqual(stayOnly);
    expect(partial.totalTravelMinutes).toBeNull();
  });

  it("마지막 곳을 빼면 시각은 그대로 두고 남은 이동만 더한다", () => {
    const [day] = removeItem([serverDay()], "d1", "i-c");
    const timed = withTravel(day, mapOf(["a", "b"], [20]));
    expect(timeline(timed)).toEqual(["a 09:00-10:00", "b 10:20-12:20"]);
    expect(timed).toMatchObject({ totalTravelMinutes: 20, totalTravelKm: 1 });
  });

  it("앞 순서로 찾은 길은 쓰지 않는다", () => {
    const [day] = moveItem([serverDay()], "d1", "i-a", "down");
    const timed = withTravel(day, mapOf(["a", "b", "c"], [49, 10]));
    expect(timeline(timed)[1]).toBe("a 11:00-12:00");
  });

  it("여러 번 고쳐도 이동 시간이 겹쳐 쌓이지 않는다", () => {
    let days = [serverDay()];
    for (const dir of ["down", "up", "down"] as const) {
      days = moveItem(days, "d1", "i-a", dir);
    }
    const timed = withTravel(days[0], mapOf(["b", "a", "c"], [49, 10]));
    expect(timeline(timed)[2]).toBe("c 12:59-13:29");
  });

  it("자정을 넘기면 23:59에서 멈춘다", () => {
    const late = makeDay([
      item("a", "20:00", "21:00"),
      item("b", "21:30", "23:30"),
    ]);
    const [day] = moveItem([late], "d1", "i-a", "down");
    expect(timeline(withTravel(day, mapOf(["b", "a"], [130])))).toEqual([
      "b 20:00-22:00",
      "a 23:59-23:59",
    ]);
  });

  it("이동 시간이 더해져 시각이 바뀌면 시각을 말하는 메모만 지운다", () => {
    const closed = "방문 예정일이 휴무일입니다.";
    const [day] = moveItem(
      [
        makeDay([
          item("a", "09:00", "10:00"),
          item("b", "10:00", "11:00", {
            notes: [closed, "10:00까지 대기가 필요합니다."],
          }),
          item("c", "11:00", "12:00"),
        ]),
      ],
      "d1",
      "i-a",
      "down",
    );
    const timed = withTravel(
      {
        ...day,
        items: [
          day.items[0],
          { ...day.items[1], notes: [closed, "11:00 마감"] },
        ],
      },
      mapOf(["b", "a"], [10]),
    );
    expect(timed.items[1].notes).toEqual([closed]);
  });

  it("대중교통 안에는 자동차 길의 합계를 채우지 않는다", () => {
    const [day] = moveItem([serverDay()], "d1", "i-a", "down");
    const timed = withTravel(day, mapOf(["b", "a", "c"], [49, 10]), "TRANSIT");
    expect(timeline(timed)[1]).toBe("a 11:49-12:49");
    expect(timed.totalTravelMinutes).toBeNull();
  });
});

describe("hasUnknownTravel", () => {
  it("고친 뒤의 구간 하나라도 모르면 참이다", () => {
    const [day] = moveItem([serverDay()], "d1", "i-a", "down");
    expect(hasUnknownTravel(day, undefined)).toBe(true);
    expect(hasUnknownTravel(day, mapOf(["b", "a", "c"], [30], ["a"]))).toBe(
      true,
    );
    expect(hasUnknownTravel(day, mapOf(["b", "a", "c"], [49, 0]))).toBe(false);
    expect(hasUnknownTravel(serverDay(), undefined)).toBe(false);
  });
});

describe("markStayOnly", () => {
  const noTravel = { totalTravelMinutes: null, totalTravelKm: null };

  it("이동 시간 없이 저장된 날에 다시 이동 시간을 넣을 수 있게 한다", () => {
    const [day] = markStayOnly([
      makeDay(
        [item("a", "09:00", "11:00"), item("b", "11:00", "13:00")],
        noTravel,
      ),
    ]);
    expect(timeline(withTravel(day, mapOf(["a", "b"], [49])))).toEqual([
      "a 09:00-11:00",
      "b 11:49-13:49",
    ]);
  });

  it("앞쪽에 이동 시간이 들어 있으면 이어 붙은 뒤쪽만 고친다", () => {
    const [day] = markStayOnly([
      makeDay(
        [
          item("a", "09:00", "10:00"),
          item("b", "10:20", "11:20"),
          item("c", "11:20", "12:20"),
        ],
        noTravel,
      ),
    ]);
    expect(timeline(withTravel(day, mapOf(["a", "b", "c"], [20, 15])))).toEqual(
      ["a 09:00-10:00", "b 10:20-11:20", "c 11:35-12:35"],
    );
  });

  it("뒤쪽 시각이 비어 있어도 이어 붙은 곳은 고치고, 빈 시각은 채우지 않는다", () => {
    const [day] = markStayOnly([
      makeDay(
        [
          item("a", "20:00", "21:00"),
          item("b", "21:00", "23:00"),
          item("c", "23:00", null),
          item("d", null, null),
        ],
        noTravel,
      ),
    ]);
    const mapDay = mapOf(["a", "b", "c", "d"], [20, 10, 60]);
    expect(timeline(withTravel(day, mapDay))).toEqual([
      "a 20:00-21:00",
      "b 21:20-23:20",
      "c 23:30-null",
      "d null-null",
    ]);
  });

  it.each([
    [
      "서버가 짠 날",
      makeDay([item("a", "09:00", "10:00"), item("b", "10:00", "11:00")]),
    ],
    [
      "이동 시간이 든 날",
      makeDay(
        [item("a", "09:00", "10:00"), item("b", "10:20", "11:00")],
        noTravel,
      ),
    ],
    [
      "시각이 없는 날",
      makeDay([item("a", null, null), item("b", null, null)], noTravel),
    ],
    ["한 곳뿐인 날", makeDay([item("a", "09:00", "10:00")], noTravel)],
  ])("%s은 그대로다", (_name, day) => {
    expect(markStayOnly([day])[0]).toBe(day);
  });
});
