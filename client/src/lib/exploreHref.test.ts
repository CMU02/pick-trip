import { describe, expect, it } from "vitest";

import { toExploreHref } from "./exploreHref";

describe("toExploreHref", () => {
  it.each([
    ["조건이 없으면 탐색 첫 화면이다", {}, "/explore"],
    [
      "탐색이 아는 조건만 옮긴다",
      {
        region: "HADONG",
        cat: "FOOD,NATURE",
        q: "녹차 밭",
        ids: "1,2",
        startDate: "2027-01-09",
        nights: "1",
      },
      "/explore?region=HADONG&cat=FOOD%2CNATURE&q=%EB%85%B9%EC%B0%A8+%EB%B0%AD&ids=1%2C2",
    ],
    [
      "regions에 지역이 하나면 region으로 옮긴다",
      { regions: "YEONGJU", nights: "1" },
      "/explore?region=YEONGJU",
    ],
    [
      "region이 있으면 regions보다 먼저다",
      { region: "HADONG", regions: "YEONGJU" },
      "/explore?region=HADONG",
    ],
    [
      "regions가 여러 곳이면 옮기지 않는다",
      { regions: "HADONG,YEONGJU" },
      "/explore",
    ],
    ["regions가 모르는 지역이면 옮기지 않는다", { regions: "X" }, "/explore"],
    [
      "같은 조건이 여러 번 오면 첫 값을 쓴다",
      { region: ["YECHEON", "HADONG"], q: ["", "a"] },
      "/explore?region=YECHEON",
    ],
    ["빈 값은 버린다", { region: "", cat: undefined, q: "" }, "/explore"],
  ])("%s", (_, params, href) => {
    expect(toExploreHref(params)).toBe(href);
  });
});
