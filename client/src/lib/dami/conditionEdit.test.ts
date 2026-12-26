import { describe, expect, it } from "vitest";
import { EMPTY_TRIP } from "@/lib/dami/snapshot";
import type { DamiTrip } from "@/types/dami";
import {
  type ConditionEditState,
  type ConditionOption,
  conditionOptions,
  conditionRemoval,
  dateChange,
  styleChange,
} from "./conditionEdit";

const state = (
  over: Partial<ConditionEditState> = {},
  trip: Partial<DamiTrip> = {},
): ConditionEditState => ({
  trip: { ...EMPTY_TRIP, region: "HADONG", travelModes: ["CAR"], ...trip },
  region: "HADONG",
  hasBasketItems: false,
  isMapAvailable: true,
  ...over,
});
const labels = (options: ConditionOption[]) =>
  options.map(({ label, isSelected }) => (isSelected ? `[${label}]` : label));

describe("동행 선택지", () => {
  it("지금 값은 고른 것으로 보이고 눌러도 바꾸지 않는다", () => {
    const options = conditionOptions(
      "COMPANION",
      state({}, { companion: "WHOLE_FAMILY" }),
    );
    expect(labels(options)).toEqual([
      "아이와 함께",
      "부모님과 함께",
      "[가족 전체]",
    ]);
    expect(options[2].change).toBeNull();
    expect(options[1].change).toEqual({
      steps: [{ kind: "companion", companion: "WITH_PARENTS" }],
      prompt: "부모님과 함께 갈 만한 곳으로 다시 골라 줘",
      withMapView: true,
    });
  });

  it("가족 전체를 고르면 가족과 함께라고 말한다", () => {
    expect(conditionOptions("COMPANION", state())[2].change?.prompt).toBe(
      "가족과 함께 갈 만한 곳으로 다시 골라 줘",
    );
  });

  it("고를 말에 없는 동행은 맨 앞에 고른 값으로 둔다", () => {
    const options = conditionOptions(
      "COMPANION",
      state({}, { companionNote: "친구들과" }),
    );
    expect(labels(options)).toEqual([
      "[친구들과]",
      "아이와 함께",
      "부모님과 함께",
      "가족 전체",
    ]);
    expect(options[0].change).toBeNull();
  });
});

describe("지역 선택지", () => {
  it("지금 보는 곳, 지역 전체, 다른 지역 순서다", () => {
    expect(labels(conditionOptions("MAP_AREA", state()))).toEqual([
      "[지금 보는 곳 근처]",
      "하동 전체",
      "영주",
      "예천",
    ]);
    expect(labels(conditionOptions("REGION", state()))).toEqual([
      "지금 보는 곳 근처",
      "[하동 전체]",
      "영주",
      "예천",
    ]);
  });

  it("지도가 없으면 근처를 고를 수 없고, 지역이 없으면 전체도 없다", () => {
    expect(
      labels(conditionOptions("REGION", state({ isMapAvailable: false }))),
    ).toEqual(["[하동 전체]", "영주", "예천"]);
    expect(
      labels(conditionOptions("MAP_AREA", state({ region: null }))),
    ).toEqual(["[지금 보는 곳 근처]", "하동", "영주", "예천"]);
  });

  it("다른 지역을 고르면 지역을 바꾸고 앞 지역의 지도 범위는 보내지 않는다", () => {
    const [near, whole, yeongju] = conditionOptions("REGION", state());
    expect(near.change).toEqual({
      steps: [],
      prompt: "지금 보는 곳 근처에서 다시 골라 줘",
      withMapView: true,
    });
    expect(whole.change).toBeNull();
    expect(yeongju.change).toEqual({
      steps: [{ kind: "region", region: "YEONGJU" }],
      prompt: "영주에서 다시 골라 줘",
      withMapView: false,
    });
  });

  it("지도 범위 대신 지역 전체를 고르면 범위를 보내지 않는다", () => {
    const [near, whole] = conditionOptions("MAP_AREA", state());
    expect(near.change).toBeNull();
    expect(whole.change).toEqual({
      steps: [],
      prompt: "하동 전체에서 다시 골라 줘",
      withMapView: false,
    });
  });
});

it("이동수단은 하나 또는 둘 다 고른다", () => {
  const options = conditionOptions(
    "TRAVEL_MODES",
    state({}, { travelModes: ["TRANSIT", "CAR"] }),
  );
  expect(labels(options)).toEqual(["자동차", "대중교통", "[둘 다]"]);
  expect(options[2].change).toBeNull();
  expect(options[1].change).toEqual({
    steps: [{ kind: "travelModes", modes: ["TRANSIT"] }],
    prompt: "대중교통으로 가기 좋은 곳으로 다시 골라 줘",
    withMapView: true,
  });
  expect(conditionOptions("TRAVEL_MODES", state())[2].change?.prompt).toBe(
    "자동차나 대중교통으로 가기 좋은 곳으로 다시 골라 줘",
  );
});

describe("날짜", () => {
  const current = { startDate: "2027-01-09", nights: 1 };

  it("같은 날짜면 바꾸지 않는다", () => {
    expect(dateChange({ ...current }, current, true)).toBeNull();
    const next = { ...current, nights: 2 };
    expect(dateChange(next, current, true)).toEqual({
      steps: [{ kind: "tripDate", tripDate: next }],
      prompt: "1월 9–11일 2박 3일로 다시 골라 줘",
      withMapView: true,
    });
  });

  it("처음 정하거나 다시 고를 추천이 없으면 고른 날짜만 말한다", () => {
    expect(dateChange(current, null, true)?.prompt).toBe("1월 9일부터 1박 2일");
    expect(dateChange({ ...current, nights: 0 }, null, true)?.prompt).toBe(
      "1월 9일 당일치기로",
    );
    expect(
      dateChange({ startDate: "2027-01-16", nights: 1 }, current, false)
        ?.prompt,
    ).toBe("1월 16일부터 1박 2일");
  });
});

it("스타일은 고른 것이 달라졌을 때만 바꾸고, 다 끄면 조건을 뺀다", () => {
  expect(styleChange(["FOOD_FOCUSED"], ["FOOD_FOCUSED"])).toBeNull();
  expect(styleChange(["FOOD_FOCUSED", "LESS_WALKING"], [])).toEqual({
    steps: [{ kind: "styles", styles: ["LESS_WALKING", "FOOD_FOCUSED"] }],
    prompt: "걷기 적게·음식 위주 조건으로 다시 골라 줘",
    withMapView: true,
  });
  expect(styleChange([], ["FOOD_FOCUSED"])).toEqual(
    conditionRemoval("STYLES", state()),
  );
  expect(styleChange([], [])).toBeNull();
});

describe("이 조건 빼기", () => {
  it("바구니에 담은 곳이 있으면 지역은 뺄 수 없다", () => {
    const s = state({ hasBasketItems: true });
    expect(conditionRemoval("REGION", s)).toBeNull();
    expect(conditionRemoval("MAP_AREA", s)).toBeNull();
  });

  it("이동수단은 뺄 수 없다", () => {
    expect(conditionRemoval("TRAVEL_MODES", state())).toBeNull();
  });

  it("지역을 빼면 지도 범위도 보내지 않는다", () => {
    expect(conditionRemoval("REGION", state())).toEqual({
      steps: [{ kind: "clearRegion" }],
      prompt: "지역은 상관없이 다시 골라 줘",
      withMapView: false,
    });
    expect(
      conditionRemoval("MAP_AREA", state({ region: null }))?.steps,
    ).toEqual([]);
  });

  it("날짜, 동행, 취향을 뺀다", () => {
    expect(conditionRemoval("TRIP_DATE", state())).toEqual({
      steps: [{ kind: "clearTripDate" }],
      prompt: "날짜는 나중에 정할게. 다시 골라 줘",
      withMapView: true,
    });
    expect(conditionRemoval("COMPANION", state())).toEqual({
      steps: [{ kind: "companion", companion: null }],
      prompt: "누구와 가는지는 상관없이 다시 골라 줘",
      withMapView: true,
    });
    expect(conditionRemoval("STYLES", state())).toEqual({
      steps: [{ kind: "styles", styles: [] }],
      prompt: "여행 취향은 상관없이 다시 골라 줘",
      withMapView: true,
    });
  });
});
