import { describe, expect, it } from "vitest";

import type { RegionArea } from "@/types/region";

import {
  COVER_REGIONS,
  type CoverRegion,
  coverTitle,
  groupByArea,
} from "./coverRegions";

const makeRegion = (name: string, area: RegionArea = "국내"): CoverRegion => ({
  id: name,
  name,
  area,
  highlights: [],
  imageUrl: "/x.jpg",
  imageAlt: name,
  href: `/explore?region=${name}`,
});

describe("coverTitle", () => {
  it("지역이 세 곳이면 이름을 나열한다", () => {
    expect(coverTitle(COVER_REGIONS)).toEqual([
      "하동, 영주, 예천에서",
      "고른 곳을 여행 일정으로",
    ]);
  });

  it("지역이 네 곳 이상이면 이름을 나열하지 않는다", () => {
    const regions = ["가", "나", "다", "라"].map((name) => makeRegion(name));

    expect(coverTitle(regions)).toEqual([
      "가고 싶은 곳을 고르면",
      "여행 일정이 돼요",
    ]);
  });
});

describe("groupByArea", () => {
  it("국내를 먼저 묶고 지역마다 원래 순서의 페이지 번호를 붙인다", () => {
    const regions = [
      makeRegion("가"),
      makeRegion("A", "해외"),
      makeRegion("나"),
      makeRegion("B", "해외"),
      makeRegion("다"),
      makeRegion("라"),
      makeRegion("마"),
    ];

    expect(groupByArea(regions)).toEqual([
      {
        area: "국내",
        regions: [
          { id: "가", name: "가", page: 0 },
          { id: "나", name: "나", page: 0 },
          { id: "다", name: "다", page: 1 },
          { id: "라", name: "라", page: 1 },
          { id: "마", name: "마", page: 2 },
        ],
      },
      {
        area: "해외",
        regions: [
          { id: "A", name: "A", page: 0 },
          { id: "B", name: "B", page: 1 },
        ],
      },
    ]);
  });

  it("지역이 없는 묶음은 빼고 돌려준다", () => {
    expect(groupByArea(COVER_REGIONS).map((group) => group.area)).toEqual([
      "국내",
    ]);
    expect(groupByArea([makeRegion("A", "해외")]).map((g) => g.area)).toEqual([
      "해외",
    ]);
  });
});

describe("COVER_REGIONS", () => {
  it("지역마다 그 지역의 둘러보기 화면으로 연결한다", () => {
    expect(COVER_REGIONS.map((region) => region.href)).toEqual([
      "/explore?region=HADONG",
      "/explore?region=YEONGJU",
      "/explore?region=YECHEON",
    ]);
  });
});
