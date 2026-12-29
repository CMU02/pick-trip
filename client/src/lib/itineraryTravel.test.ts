import { describe, expect, it } from "vitest";

import type { Day, Item } from "@/types/itinerary";
import type { ItineraryMapDay } from "@/types/map";

import { moveItem, removeItem } from "./itineraryEdit";
import {
  dayTravelLabel,
  hasUnknownTravel,
  legMinutes,
  markStayOnly,
  withTravel,
} from "./itineraryTravel";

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

describe("legMinutes", () => {
  const sum = (legs: (number | null)[]) =>
    legs.reduce<number>((total, leg) => total + (leg ?? 0), 0);

  it("간격의 합이 하루 합계와 같으면 길찾기 대신 간격을 쓴다", () => {
    expect(legMinutes(serverDay(), mapOf(["a", "b", "c"], [25, 8]))).toEqual([
      20, 10,
    ]);
  });

  describe("개장 대기가 낀 날", () => {
    // a와 b 사이는 이동 50분, b와 c 사이는 이동 60분과 대기 70분이다.
    const waitingDay = () =>
      makeDay(
        [
          item("a", "09:00", "10:00"),
          item("b", "10:50", "11:50"),
          item("c", "14:00", "15:00"),
        ],
        { totalTravelMinutes: 110 },
      );

    it.each([
      [55, 62],
      [45, 62],
      [45, 40],
      [90, 200],
      [0, 60],
    ])("길찾기가 %i분, %i분이어도 구간의 합이 하루 합계다", (first, second) => {
      const day = waitingDay();
      const legs = legMinutes(day, mapOf(["a", "b", "c"], [first, second]));
      expect(sum(legs)).toBe(110);
      expect(legs[0]).toBeGreaterThan(0);
      expect(legs[0]).toBeLessThanOrEqual(50);
      expect(legs[1]).toBeLessThanOrEqual(130);
    });

    // 9시부터 한 시간씩 머물고, 그 사이의 간격이 gaps인 하루.
    const dayOf = (gaps: number[], total: number | null) => {
      let end = 9 * 60;
      const at = (minutes: number) =>
        `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
      const items = [0, ...gaps].map((gap, i) => {
        const start = end + gap;
        end = start + 60;
        return item("abcd"[i], at(start), at(end));
      });
      return makeDay(items, { totalTravelMinutes: total });
    };
    const ids = ["a", "b", "c", "d"];

    it.each([
      ["대기가 없는 구간은 간격 그대로다", [90, 30], 80, [55, 33], [50, 30]],
      [
        "대기가 있는 구간이 여럿이면 남은 합계만 나눈다",
        [90, 30, 120],
        110,
        [44, 33, 44],
        [40, 30, 40],
      ],
      ["바로 옆이면 간격 0분은 0분이다", [0, 120], 50, [3, 55], [0, 50]],
      [
        "모두 대기가 없어 보여 나눌 곳이 없으면 모두 비율로 맞춘다",
        [33, 33],
        60,
        [30, 30],
        [30, 30],
      ],
      [
        "남은 합계가 모자라면 모두 비율로 맞춘다",
        [60, 100],
        60,
        [60, 20],
        [45, 15],
      ],
    ])("%s", (_, gaps, total, roads, legs) => {
      const day = dayOf(gaps, total);
      const mapDay = mapOf(ids.slice(0, gaps.length + 1), roads);
      expect(legMinutes(day, mapDay)).toEqual(legs);
    });

    it.each([
      ["긴 길의 15분까지는 이동", 115, 100, 115],
      ["긴 길의 15분이 넘으면 대기", 125, 100, 100],
      ["짧은 길의 3분까지는 이동", 6, 3, 6],
      ["짧은 길의 3분이 넘으면 대기", 7, 3, 3],
      ["그 사이는 3할까지 이동", 52, 40, 52],
      ["3할이 넘으면 대기", 53, 40, 40],
      ["0분은 모르는 것", 0, 8, 8],
    ])("합계가 없는 날: %s", (_, gap, road, shown) => {
      const mapDay = mapOf(["a", "b"], [road]);
      const day = dayOf([gap], null);
      expect(legMinutes(day, mapDay)).toEqual([shown]);
      expect(withTravel(day, mapDay).totalTravelMinutes).toBe(shown);
    });

    it("구간이 하나면 하루 합계가 곧 그 구간이다", () => {
      const day = makeDay(
        [item("a", "09:00", "10:00"), item("b", "12:00", "13:00")],
        { totalTravelMinutes: 50 },
      );
      for (const minutes of [55, 45]) {
        expect(legMinutes(day, mapOf(["a", "b"], [minutes]))).toEqual([50]);
      }
    });

    it("길을 모르면 대기가 섞인 간격을 이동 시간이라고 하지 않는다", () => {
      expect(legMinutes(waitingDay(), undefined)).toEqual([null, null]);
      expect(legMinutes(waitingDay(), mapOf(["a", "b", "c"], null))).toEqual([
        null,
        null,
      ]);
    });
  });

  it("고친 날은 앞 구간에 간격을, 고친 뒤 구간에 길찾기 시간을 쓰고 그 합이 합계다", () => {
    const [day] = removeItem(
      [
        makeDay([
          item("a", "09:00", "10:00"),
          item("b", "10:50", "11:50"),
          item("c", "12:20", "13:20"),
          item("d", "13:30", "14:30"),
        ]),
      ],
      "d1",
      "i-c",
    );
    const mapDay = mapOf(["a", "b", "d"], [55, 17]);
    const timed = withTravel(day, mapDay);
    expect(timeline(timed)).toEqual([
      "a 09:00-10:00",
      "b 10:50-11:50",
      "d 12:07-13:07",
    ]);
    expect(legMinutes(timed, mapDay)).toEqual([50, 17]);
    expect(timed.totalTravelMinutes).toBe(67);
  });

  it("고친 날의 앞 구간에 개장 대기가 있으면 대기를 합계에 넣지 않는다", () => {
    const [day] = moveItem(
      [
        makeDay([
          item("a", "09:00", "10:00"),
          item("b", "12:00", "13:00"),
          item("c", "13:10", "14:10"),
          item("d", "14:20", "15:20"),
        ]),
      ],
      "d1",
      "i-c",
      "down",
    );
    const mapDay = mapOf(["a", "b", "d", "c"], [55, 17, 9]);
    const timed = withTravel(day, mapDay);
    expect(legMinutes(timed, mapDay)).toEqual([55, 17, 9]);
    expect(timed.totalTravelMinutes).toBe(81);
  });

  it("마지막 곳만 뺀 날도 남은 구간의 합이 합계다", () => {
    const [day] = removeItem([serverDay()], "d1", "i-c");
    const mapDay = mapOf(["a", "b"], [18]);
    const timed = withTravel(day, mapDay);
    expect(legMinutes(timed, mapDay)).toEqual([20]);
    expect(timed.totalTravelMinutes).toBe(20);
  });

  it("앱에서 저장해 합계가 없는 날도 시각표의 간격을 쓴다", () => {
    const day = makeDay(
      [item("a", "11:00", "12:00"), item("b", "12:50", "13:50")],
      { totalTravelMinutes: null, totalTravelKm: null },
    );
    const mapDay = mapOf(["a", "b"], [55]);
    const timed = withTravel(day, mapDay);
    expect(legMinutes(timed, mapDay)).toEqual([50]);
    expect(timed.totalTravelMinutes).toBe(50);
  });

  it("시각이 없으면 길찾기 시간을 쓰되, 합계가 있으면 거기에 맞춘다", () => {
    const items = [item("a", null, null), item("b", null, null)];
    const mapDay = mapOf(["a", "b"], [55]);
    expect(
      legMinutes(makeDay(items, { totalTravelMinutes: null }), mapDay),
    ).toEqual([55]);
    expect(
      legMinutes(makeDay(items, { totalTravelMinutes: 50 }), mapDay),
    ).toEqual([50]);
  });

  it("자정에 잘린 구간은 0분이라고 하지 않고, 합은 하루 합계다", () => {
    // 실제로는 b까지 50분, c까지 60분 걸린다.
    const day = makeDay(
      [
        item("a", "20:00", "21:00"),
        item("b", "21:50", "23:30"),
        item("c", "23:59", "23:59"),
      ],
      { totalTravelMinutes: 110 },
    );
    const legs = legMinutes(day, mapOf(["a", "b", "c"], [55, 66]));
    expect(sum(legs)).toBe(110);
    expect(legs[0]).toBeLessThanOrEqual(50);
    expect(legs[1]).toBeGreaterThan(29);
  });

  it("고쳐서 자정에 잘린 날도 구간의 합이 합계다", () => {
    const late = makeDay([
      item("a", "20:00", "21:00"),
      item("b", "21:30", "23:30"),
    ]);
    const [day] = moveItem([late], "d1", "i-a", "down");
    const mapDay = mapOf(["b", "a"], [130]);
    const timed = withTravel(day, mapDay);
    expect(legMinutes(timed, mapDay)).toEqual([130]);
    expect(timed.totalTravelMinutes).toBe(130);
  });
});

describe("dayTravelLabel", () => {
  const day = (over: Partial<Day> = {}) =>
    makeDay([item("a", "11:00", "11:00"), item("b", "11:50", "12:50")], {
      totalTravelMinutes: 50,
      totalTravelKm: 12.4,
      ...over,
    });
  const mapDay = mapOf(["a", "b"], [55]);

  it("자동차의 시간은 시각표를 매긴 서버 합계, 거리는 길찾기 값이다", () => {
    expect(dayTravelLabel(day(), "CAR", mapDay)).toBe("50분 · 1km");
  });

  it("길을 모르면 거리도 서버 값이다", () => {
    expect(dayTravelLabel(day(), "CAR")).toBe("50분 · 12.4km");
  });

  it("합계도 길도 없으면 null이다", () => {
    const empty = day({ totalTravelMinutes: null, totalTravelKm: null });
    expect(dayTravelLabel(empty, "CAR")).toBeNull();
  });

  it("대중교통은 길이 있어도 서버 값만 쓴다", () => {
    expect(dayTravelLabel(day(), "TRANSIT", mapDay)).toBe("50분 · 12.4km");
  });

  it("위치를 모르는 곳이 있어 합계를 못 채워도 아는 구간은 구간과 같은 시간으로 더한다", () => {
    const items = [
      item("a", "09:00", "10:00"),
      item("b", "10:50", "11:50"),
      item("c", "12:30", "13:00"),
    ];
    const partial = mapOf(["a", "b", "c"], [55], ["c"]);
    const timed = withTravel(
      makeDay(items, { totalTravelMinutes: null, totalTravelKm: null }),
      partial,
    );
    expect(legMinutes(timed, partial)).toEqual([50, null]);
    expect(dayTravelLabel(timed, "CAR", partial)).toBe("50분 · 1km");
  });
});

describe("이동 시간이 빠진 채 합계만 채워진 날", () => {
  // 앱에서 저장한 날은 앞 구간의 이동 시간이 빠져 있을 수 있다. 합계는 길찾기로 채운다.
  it.each([
    ["뒤 구간에 대기가 없는", "12:10", [10, 10], 20],
    ["뒤 구간에 대기가 있는", "12:30", [10, 10], 20],
    ["빠진 구간이 1분인", "12:10", [1, 10], 11],
  ])("%s 날도 채운 뒤의 구간 합이 하루 합계다", (_, start, roads, total) => {
    const items = [
      item("a", "10:00", "11:00"),
      item("b", "11:00", "12:00"),
      item("c", start, "13:00"),
    ];
    const mapDay = mapOf(["a", "b", "c"], roads);
    const filled = withTravel(
      makeDay(items, { totalTravelMinutes: null }),
      mapDay,
    );
    expect(filled.totalTravelMinutes).toBe(total);
    expect(legMinutes(filled, mapDay)).toEqual(roads);
  });
});

describe("대중교통으로 저장한 것으로 보이는 날", () => {
  const pair = (start: string, total: number) =>
    makeDay([item("a", "09:00", "10:00"), item("b", start, "13:00")], {
      totalTravelMinutes: total,
    });

  it.each([
    ["합계가 길찾기의 2배를 넘으면 길찾기 시간", "11:35", 95, 20, 20],
    ["조금 다를 뿐이면 시각표의 시간", "10:50", 50, 55, 50],
    ["2배를 넘어도 차이가 10분 이하면 시각표의 시간", "10:05", 5, 2, 5],
    ["차이가 커도 2배까지는 시각표의 시간", "11:20", 80, 40, 80],
  ])("%s을 구간과 하루 합계에 쓴다", (_, start, total, road, shown) => {
    const day = pair(start, total);
    const mapDay = mapOf(["a", "b"], [road]);
    expect(withTravel(day, mapDay)).toBe(day);
    expect(legMinutes(day, mapDay)).toEqual([shown]);
    expect(dayTravelLabel(day, undefined, mapDay)).toBe(
      `${shown === 80 ? "1시간 20" : shown}분 · 1km`,
    );
  });

  it("모르는 길이 있으면 견줄 수 없어 서버 합계를 둔다", () => {
    const day = pair("11:35", 95);
    expect(dayTravelLabel(day, undefined, mapOf(["a", "b"], null))).toBe(
      "1시간 35분 · 12km",
    );
  });

  it("이동 수단을 아는 자동차 안은 합계가 아무리 길어도 서버 값이다", () => {
    const day = pair("11:35", 95);
    const mapDay = mapOf(["a", "b"], [20]);
    expect(legMinutes(day, mapDay, "CAR")).toEqual([95]);
    expect(dayTravelLabel(day, "CAR", mapDay)).toBe("1시간 35분 · 1km");
  });

  it("대중교통 안은 길찾기와 견주지 않는다", () => {
    const day = pair("11:35", 95);
    expect(dayTravelLabel(day, "TRANSIT", mapOf(["a", "b"], [20]))).toBe(
      "1시간 35분 · 12km",
    );
  });
});
