import { describe, expect, it } from "vitest";
import type { DamiAction } from "@/types/dami";
import {
  COMPANION_FROM_SERVER,
  parseDateKey,
  planDamiActions,
  STYLE_FROM_SERVER,
} from "./actions";

const act = (
  a: Partial<DamiAction> & Pick<DamiAction, "type">,
): DamiAction => ({
  region: null,
  startDate: null,
  nights: null,
  companion: null,
  styles: null,
  travelModes: null,
  contentIds: null,
  priority: null,
  stayMinutes: null,
  departTime: null,
  ...a,
});
const none = { region: null, tripDate: null };
const plan = (a: Partial<DamiAction> & Pick<DamiAction, "type">) =>
  planDamiActions([act(a)], none);

describe("planDamiActions", () => {
  it("서버 순서를 지킨다", () => {
    const steps = planDamiActions(
      [
        act({ type: "SET_REGION", region: "HADONG" }),
        act({ type: "SET_TRIP_DATE", startDate: "2026-12-30", nights: 1 }),
        act({ type: "ADD_PLACES", contentIds: ["a", "b"] }),
        act({ type: "REMOVE_PLACE", contentIds: ["c"] }),
      ],
      none,
    );
    expect(steps).toEqual([
      { kind: "region", region: "HADONG" },
      { kind: "tripDate", tripDate: { startDate: "2026-12-30", nights: 1 } },
      { kind: "addPlaces", contentIds: ["a", "b"] },
      { kind: "removePlaces", contentIds: ["c"] },
    ]);
  });

  it("동행·스타일·이동수단을 웹 값으로 바꾼다", () => {
    const steps = planDamiActions(
      [
        act({ type: "SET_COMPANION", companion: "WITH_CHILD" }),
        act({
          type: "SET_STYLES",
          styles: ["INDOOR_ALTERNATIVE", "FOOD_FOCUSED", "constructor"],
        }),
        act({ type: "SET_TRAVEL_MODES", travelModes: ["CAR", "BIKE"] }),
      ],
      none,
    );
    expect(steps).toEqual([
      { kind: "companion", companion: "WITH_KIDS" },
      { kind: "styles", styles: ["INDOOR_NEEDED", "FOOD_FOCUSED"] },
      { kind: "travelModes", modes: ["CAR"] },
    ]);
    expect(COMPANION_FROM_SERVER.WITH_PARENTS).toBe("WITH_PARENTS");
    expect(STYLE_FROM_SERVER.LESS_WALKING).toBe("LESS_WALKING");
  });

  it("모르는 값은 버리고 명시적 null 동행은 해제로 남긴다", () => {
    const steps = planDamiActions(
      [
        act({ type: "SET_REGION", region: "SEOUL" }),
        act({ type: "SET_COMPANION", companion: "ALONE" }),
        act({ type: "SET_COMPANION", companion: "constructor" }),
        act({ type: "SET_COMPANION", companion: null }),
        act({ type: "SET_TRAVEL_MODES", travelModes: ["BIKE"] }),
        act({ type: "ADD_PLACES", contentIds: [] }),
        act({ type: "REMOVE_PLACE" }),
      ],
      none,
    );
    expect(steps).toEqual([{ kind: "companion", companion: null }]);
    expect(plan({ type: "SET_STYLES" })).toEqual([
      { kind: "styles", styles: [] },
    ]);
  });

  it("지금과 같은 지역이면 step이 없다", () => {
    expect(
      planDamiActions([act({ type: "SET_REGION", region: "YEONGJU" })], {
        region: "YEONGJU",
        tripDate: null,
      }),
    ).toEqual([]);
  });

  it("달력에 없는 날이나 0~30 정수가 아닌 박 수는 버린다", () => {
    const date = (startDate: string | null, nights: number | null) =>
      plan({ type: "SET_TRIP_DATE", startDate, nights });
    for (const [startDate, nights] of [
      ["2027-02-31", 1],
      ["2027-5-1", 1],
      [null, 1],
      ["2027-05-01", null],
      ["2027-05-01", -1],
      ["2027-05-01", 31],
      ["2027-05-01", 1.5],
    ] as const)
      expect(date(startDate, nights)).toEqual([]);
    expect(date("2027-05-01", 0)).toHaveLength(1);
    expect(date("2028-02-29", 30)).toHaveLength(1);
  });

  it("지금과 같은 날짜는 건너뛴다", () => {
    const date = (nights: number) =>
      planDamiActions(
        [act({ type: "SET_TRIP_DATE", startDate: "2026-12-30", nights })],
        { region: null, tripDate: { startDate: "2026-12-30", nights: 1 } },
      );
    expect(date(1)).toEqual([]);
    expect(date(2)).toHaveLength(1);
  });

  it("출발 시각은 05:00~18:00만 받는다", () => {
    const depart = (departTime: string | null) =>
      plan({ type: "SET_DEPART_TIME", departTime });
    expect(depart("10:00:00")).toEqual([{ kind: "departTime", time: "10:00" }]);
    for (const t of [null, "10시", "25:99", "04:59", "18:01", "10:75"])
      expect(depart(t)).toEqual([]);
    expect(depart("05:00")).toHaveLength(1);
    expect(depart("18:00")).toHaveLength(1);
  });

  it("우선순위를 웹 값으로 바꾼다", () => {
    const priority = (value: string | null) =>
      plan({ type: "SET_PRIORITY", contentIds: ["a"], priority: value });
    for (const [server, web] of [
      ["MUST_VISIT", "MUST"],
      ["PREFERRED", "SHOULD"],
      ["OPTIONAL", "OPTIONAL"],
    ])
      expect(priority(server)).toEqual([
        { kind: "priority", contentIds: ["a"], priority: web },
      ]);
    expect(priority("WHATEVER")).toEqual([]);
    expect(priority(null)).toEqual([]);
  });

  it("머무는 시간은 10~480분 정수만 받는다", () => {
    const stay = (stayMinutes: number) =>
      plan({ type: "SET_STAY_MINUTES", contentIds: ["a"], stayMinutes });
    expect(stay(120)).toEqual([
      { kind: "stayMinutes", contentIds: ["a"], minutes: 120 },
    ]);
    for (const m of [9, 481, 10.5]) expect(stay(m)).toEqual([]);
  });
});

describe("parseDateKey", () => {
  it("로컬 날짜로 읽는다", () => {
    expect(parseDateKey("2026-12-30")).toEqual(new Date(2026, 11, 30));
    expect(parseDateKey("2026-13-01")).toBeNull();
  });
});
