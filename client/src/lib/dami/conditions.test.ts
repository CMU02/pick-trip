import { describe, expect, it } from "vitest";
import { dateAction } from "@/lib/dami/surfaceRules";
import type { DamiAction, DamiReply, DamiTrip } from "@/types/dami";
import type { Region } from "@/types/region";
import { conditionChips, formatTripDays, withRo } from "./conditions";

const trip = (over: Partial<DamiTrip> = {}): DamiTrip => ({
  region: "HADONG",
  tripDate: { startDate: "2027-01-09", nights: 1 },
  companion: "WHOLE_FAMILY",
  companionNote: null,
  styles: ["FOOD_FOCUSED", "LESS_WALKING"],
  travelModes: ["CAR"],
  departTime: null,
  ...over,
});

type ChipReply = Pick<DamiReply, "conditions" | "actions" | "companionNote">;
const reply = (over: Partial<ChipReply> = {}): ChipReply => ({
  conditions: null,
  actions: [],
  companionNote: null,
  ...over,
});
const action = (type: DamiAction["type"]): DamiAction => ({
  ...dateAction({ startDate: "2027-01-09", nights: 1 }),
  type,
});
const labels = (
  r: ChipReply,
  t: DamiTrip = trip(),
  region: Region | null = "HADONG",
) => conditionChips(r, t, region).map((chip) => chip.label);

describe("conditionChips", () => {
  it("모든 조건을 정해진 순서로 적는다", () => {
    expect(
      conditionChips(
        reply({
          conditions: [
            "STYLES",
            "TRAVEL_MODES",
            "COMPANION",
            "TRIP_DATE",
            "REGION",
            "MAP_AREA",
          ],
        }),
        trip(),
        "HADONG",
      ),
    ).toEqual([
      { key: "MAP_AREA", label: "지도에 보이는 곳" },
      { key: "REGION", label: "하동 전체" },
      { key: "TRIP_DATE", label: "1월 9–10일 · 1박 2일" },
      { key: "COMPANION", label: "가족과 함께" },
      { key: "TRAVEL_MODES", label: "자동차로" },
      { key: "STYLES", label: "걷기 적게·음식 위주" },
    ]);
  });

  it("지도 범위는 지역이 없어도 나오고, 지역 전체는 지역이 있어야 나온다", () => {
    expect(labels(reply({ conditions: ["MAP_AREA"] }), trip(), null)).toEqual([
      "지도에 보이는 곳",
    ]);
    expect(labels(reply({ conditions: ["REGION"] }), trip(), null)).toEqual([]);
  });

  it("고를 말에 없는 동행은 그 말 그대로 보여 준다", () => {
    const r = reply({ conditions: ["COMPANION"] });
    expect(
      labels(r, trip({ companion: null, companionNote: "친구들과" })),
    ).toEqual(["친구들과"]);
    expect(
      labels(r, trip({ companion: "WITH_KIDS", companionNote: "친구들과" })),
    ).toEqual(["아이와 함께"]);
  });

  it("값이 없는 조건은 칩을 만들지 않는다", () => {
    expect(
      labels(
        reply({
          conditions: ["TRIP_DATE", "COMPANION", "TRAVEL_MODES", "STYLES"],
        }),
        trip({ tripDate: null, companion: null, travelModes: [], styles: [] }),
      ),
    ).toEqual([]);
  });

  it("이동수단 둘을 함께 적는다", () => {
    expect(
      labels(
        reply({ conditions: ["TRAVEL_MODES"] }),
        trip({ travelModes: ["CAR", "TRANSIT"] }),
      ),
    ).toEqual(["자동차·대중교통으로"]);
  });

  it("예전 서버의 답은 이번 답이 정한 것만 보여 준다", () => {
    const actions = [action("SET_COMPANION"), action("ADD_PLACES")];
    expect(labels(reply({ actions }))).toEqual(["가족과 함께"]);
    expect(labels(reply({ actions, conditions: [] }))).toEqual([]);
    expect(
      labels(
        reply({ companionNote: "친구들과" }),
        trip({ companion: null, companionNote: "친구들과" }),
      ),
    ).toEqual(["친구들과"]);
  });
});

it("formatTripDays는 당일치기, 한 달 안, 두 달, 두 해에 걸친 날을 적는다", () => {
  const days = (startDate: string, nights: number) =>
    formatTripDays({ startDate, nights });
  expect(days("2027-01-09", 0)).toBe("1월 9일");
  expect(days("2027-01-09", 2)).toBe("1월 9–11일");
  expect(days("2027-01-30", 2)).toBe("1월 30일–2월 1일");
  expect(days("2027-12-31", 1)).toBe("12월 31일–1월 1일");
});

it("withRo는 받침에 따라 로와 으로를 고른다", () => {
  expect(withRo("자동차")).toBe("자동차로");
  expect(withRo("1박 2일")).toBe("1박 2일로");
  expect(withRo("대중교통")).toBe("대중교통으로");
  expect(withRo("AI")).toBe("AI로");
  expect(withRo("부석사 [유네스코 세계유산]")).toBe(
    "부석사 [유네스코 세계유산]으로",
  );
  expect(withRo("덕산서원(영주)")).toBe("덕산서원(영주)로");
});
