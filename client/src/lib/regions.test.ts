import { describe, expect, it } from "vitest";

import { REGIONS } from "@/types/region";

import { groupByArea, regionNames, toRegionOptions } from "./regions";

describe("regionNames", () => {
  it("몇 곳 안 되면 이름을 나열한다", () => {
    expect(regionNames()).toBe("하동, 영주, 예천");
    expect(regionNames("·")).toBe("하동·영주·예천");
  });

  it("지역이 늘면 개수로 줄인다", () => {
    expect(regionNames("·", [...REGIONS, "HADONG", "YEONGJU"])).toBe(
      "하동 등 5개 지역",
    );
  });
});

describe("groupByArea", () => {
  it("국내, 해외 순으로 묶고 지역이 없는 묶음은 뺀다", () => {
    const abroad = { id: "KYOTO", name: "교토", area: "해외" as const };

    expect(groupByArea([abroad, ...toRegionOptions(["HADONG"])])).toEqual([
      { area: "국내", regions: [{ id: "HADONG", name: "하동", area: "국내" }] },
      { area: "해외", regions: [abroad] },
    ]);
    expect(groupByArea([abroad]).map((group) => group.area)).toEqual(["해외"]);
  });
});
