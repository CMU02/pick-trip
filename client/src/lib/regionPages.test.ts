import { describe, expect, it } from "vitest";

import { REGIONS } from "@/types/region";

import { regionFromSlug, regionPageCount, regionPath } from "./regionPages";

describe("regionPath", () => {
  it("첫 장은 번호 없이, 다음 장은 번호를 붙인다", () => {
    expect(regionPath("HADONG")).toBe("/regions/hadong");
    expect(regionPath("HADONG", 1)).toBe("/regions/hadong");
    expect(regionPath("YECHEON", 3)).toBe("/regions/yecheon/page/3");
  });
});

describe("regionFromSlug", () => {
  it.each(REGIONS)("%s의 주소에서 같은 지역을 찾는다", (region) => {
    const slug = regionPath(region).split("/").at(-1) ?? "";

    expect(regionFromSlug(slug)).toBe(region);
  });

  it.each(["HADONG", "Hadong", "seoul", ""])(
    "%o은 지역 주소가 아니다",
    (slug) => {
      expect(regionFromSlug(slug)).toBeNull();
    },
  );
});

describe("regionPageCount", () => {
  it.each([
    [0, 1],
    [1, 1],
    [24, 1],
    [25, 2],
    [48, 2],
    [190, 8],
  ])("%i곳이면 %i장이다", (total, count) => {
    expect(regionPageCount(total)).toBe(count);
  });
});
