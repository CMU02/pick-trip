import { beforeEach, describe, expect, it } from "vitest";

import { EMPTY_TRIP } from "@/lib/dami/snapshot";
import type { DamiTrip } from "@/types/dami";

import { tripKeyOf, useDayStartStore } from "./dayStartStore";

const TRIP: DamiTrip = {
  ...EMPTY_TRIP,
  region: "HADONG",
  tripDate: { startDate: "2027-01-09", nights: 1 },
};

describe("tripKeyOf", () => {
  it("지역, 날짜, 박 수가 다르면 다르다", () => {
    const keys = [
      TRIP,
      { ...TRIP, region: "YEONGJU" as const },
      { ...TRIP, tripDate: { startDate: "2027-01-10", nights: 1 } },
      { ...TRIP, tripDate: { startDate: "2027-01-09", nights: 2 } },
      { ...TRIP, tripDate: null },
      EMPTY_TRIP,
    ].map(tripKeyOf);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("다른 조건은 보지 않는다", () => {
    expect(
      tripKeyOf({ ...TRIP, companion: "WITH_KIDS", departTime: "10:00" }),
    ).toBe(tripKeyOf(TRIP));
  });
});

describe("useDayStartStore", () => {
  beforeEach(() => useDayStartStore.getState().reset());

  it("어느 여행의 시각인지와 함께 두고, 비울 수 있다", () => {
    const { set, reset } = useDayStartStore.getState();
    set("k", [null, "10:00"]);
    expect(useDayStartStore.getState()).toMatchObject({
      tripKey: "k",
      times: [null, "10:00"],
    });
    reset();
    expect(useDayStartStore.getState()).toMatchObject({
      tripKey: "",
      times: [],
    });
  });
});
