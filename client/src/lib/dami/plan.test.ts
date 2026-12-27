import { describe, expect, it } from "vitest";

import type { BasketItem } from "@/types/basket";
import type { DamiSnapshot, DamiTrip } from "@/types/dami";
import type { Region } from "@/types/region";

import { loginHref, planHref, planOptions } from "./plan";

const TRIP: DamiTrip = {
  region: "HADONG",
  tripDate: { startDate: "2027-01-09", nights: 1 },
  companion: "WITH_KIDS",
  companionNote: null,
  styles: ["INDOOR_NEEDED", "LESS_WALKING"],
  travelModes: [],
  departTime: null,
};
const snapshot = (
  trip: Partial<DamiTrip> = {},
  basket: BasketItem[] = [],
): DamiSnapshot => ({
  trip: { ...TRIP, ...trip },
  basket,
});
const item = (
  id: string,
  region: Region = "HADONG",
  isStart = false,
): BasketItem => ({
  content: { id, name: id, region, imageUrl: null, address: "" },
  addedAt: 1,
  priority: null,
  desiredStayMinutes: null,
  ...(isStart && { isStart: true }),
});

describe("planHref", () => {
  it("정한 조건을 일정 화면 주소로 옮기고 바로 만들게 한다", () => {
    const url = new URL(planHref(snapshot()) ?? "", "https://example.com");
    expect(url.pathname).toBe("/itinerary");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      regions: "HADONG",
      startDate: "2027-01-09",
      nights: "1",
      companions: "WITH_KIDS,INDOOR_NEEDED,LESS_WALKING",
      resume: "1",
    });
  });

  it("지역이나 날짜가 없으면 주소를 만들지 않는다", () => {
    expect(planHref(snapshot({ region: null }))).toBeNull();
    expect(planHref(snapshot({ tripDate: null }))).toBeNull();
  });
});

describe("planOptions", () => {
  it("정하지 않은 이동수단은 자동차이고, 바구니의 장소만 쓰며, 출발 시각은 보내지 않는다", () => {
    expect(planOptions(snapshot())).toEqual({
      mode: "STRICT",
      travelModes: ["CAR"],
    });
  });

  it("정한 이동수단과 첫째 날 출발 시각을 넘긴다", () => {
    expect(
      planOptions(
        snapshot({ travelModes: ["CAR", "TRANSIT"], departTime: "10:30" }),
      ),
    ).toEqual({
      mode: "STRICT",
      travelModes: ["CAR", "TRANSIT"],
      dayStartTimes: ["10:30"],
    });
  });

  it("둘째 날부터의 출발 시각을 첫째 날 뒤에 잇는다", () => {
    expect(
      planOptions(snapshot({ departTime: "10:30" }), [null, "08:00"])
        .dayStartTimes,
    ).toEqual(["10:30", null, "08:00"]);
    expect(planOptions(snapshot(), ["08:00"]).dayStartTimes).toEqual([
      null,
      "08:00",
    ]);
  });

  it("모두 비었으면 출발 시각을 싣지 않는다", () => {
    expect(planOptions(snapshot(), [null, null])).not.toHaveProperty(
      "dayStartTimes",
    );
  });

  it("출발 표시를 한 곳을 넘기되, 이 여행에 들어가지 않는 다른 지역이면 뺀다", () => {
    expect(
      planOptions(snapshot({}, [item("a"), item("b", "HADONG", true)])),
    ).toMatchObject({ startContentId: "b" });
    expect(
      planOptions(snapshot({}, [item("a"), item("b", "YEONGJU", true)])),
    ).not.toHaveProperty("startContentId");
  });
});

describe("loginHref", () => {
  it("돌아올 주소의 조건이 잘리지 않게 통째로 감싼다", () => {
    const next = planHref(snapshot()) ?? "";
    const url = new URL(loginHref(next), "https://example.com");
    expect([...url.searchParams.keys()]).toEqual(["next"]);
    expect(url.searchParams.get("next")).toBe(next);
  });
});
