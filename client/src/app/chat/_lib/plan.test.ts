import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  PENDING_GENERATE_OPTIONS_KEY,
  savePendingGenerateOptions,
} from "@/lib/pendingGenerate";
import type { DamiSnapshot, DamiTrip } from "@/types/dami";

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
const snapshot = (trip: Partial<DamiTrip> = {}): DamiSnapshot => ({
  trip: { ...TRIP, ...trip },
  basket: [],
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
  it("정하지 않은 이동수단은 모두 비교하고 출발 시각은 보내지 않는다", () => {
    expect(planOptions(snapshot())).toEqual({
      travelModes: ["CAR", "TRANSIT"],
    });
  });

  it("담이와 정한 이동수단과 첫째 날 출발 시각을 넘긴다", () => {
    expect(
      planOptions(snapshot({ travelModes: ["TRANSIT"], departTime: "10:30" })),
    ).toEqual({ travelModes: ["TRANSIT"], dayStartTimes: ["10:30"] });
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

describe("savePendingGenerateOptions", () => {
  beforeEach(() => sessionStorage.clear());

  it("일정 화면이 읽을 자리에 남긴다", () => {
    savePendingGenerateOptions({ travelModes: ["CAR"] });
    expect(sessionStorage.getItem(PENDING_GENERATE_OPTIONS_KEY)).toBe(
      '{"travelModes":["CAR"]}',
    );
  });

  it("저장이 막혀도 멈추지 않는다", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("막힘");
    });
    expect(() => savePendingGenerateOptions({})).not.toThrow();
  });
});
