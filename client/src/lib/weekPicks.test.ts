import { describe, expect, it } from "vitest";

import type { Content, ContentCategory } from "@/types/content";
import { REGIONS } from "@/types/region";

import {
  koreanDate,
  pickWeekContents,
  townOf,
  weekIndex,
  weekPage,
  weekRegion,
} from "./weekPicks";

const makeContent = (
  id: string,
  category?: ContentCategory,
  imageUrl: string | null = "/x.jpg",
): Content => ({
  id,
  name: `콘텐츠 ${id}`,
  region: "HADONG",
  category,
  imageUrl,
  address: "경상남도 하동군",
  summary: "요약",
  indoor: false,
});

// 2026-12-21(월) 00:00 KST
const MONDAY = new Date("2026-12-21T00:00:00+09:00");
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const addWeeks = (weeks: number) =>
  new Date(MONDAY.getTime() + weeks * WEEK_MS);

describe("weekPage", () => {
  it("같은 지역이 다시 올 때마다 다른 묶음을 받는다", () => {
    const cycle = REGIONS.length;
    const pages = [0, 1, 2].map((i) => weekPage(addWeeks(i * cycle)));

    expect(new Set(pages)).toEqual(new Set([0, 1, 2]));
  });
});

describe("koreanDate", () => {
  it("한국 시간 새벽에도 오늘 날짜를 돌려준다", () => {
    expect(koreanDate(MONDAY)).toBe("2026-12-21");
    expect(koreanDate(new Date(MONDAY.getTime() - 1))).toBe("2026-12-20");
  });
});

describe("weekIndex", () => {
  it("한국 시간 월요일 0시에 다음 주로 넘어간다", () => {
    const beforeMidnight = new Date("2026-12-20T23:59:59.999+09:00");

    expect(weekIndex(MONDAY)).toBe(weekIndex(beforeMidnight) + 1);
  });

  it("월요일 0시부터 일요일 끝까지는 같은 주다", () => {
    const sundayEnd = new Date("2026-12-27T23:59:59.999+09:00");

    expect(weekIndex(sundayEnd)).toBe(weekIndex(MONDAY));
    expect(weekIndex(addWeeks(1))).toBe(weekIndex(MONDAY) + 1);
  });
});

describe("weekRegion", () => {
  it("매주 다른 지역을 돌아가며 소개하고 한 바퀴 뒤에 반복한다", () => {
    const cycle = REGIONS.map((_, i) => weekRegion(addWeeks(i)));

    expect(new Set(cycle).size).toBe(REGIONS.length);
    expect(weekRegion(addWeeks(REGIONS.length))).toBe(cycle[0]);
  });
});

describe("pickWeekContents", () => {
  it("사진이 없는 곳은 뺀다", () => {
    const picks = pickWeekContents([
      makeContent("1", "FOOD", null),
      makeContent("2", "FOOD"),
    ]);

    expect(picks.map((c) => c.id)).toEqual(["2"]);
  });

  it("여행지로 보기 어려운 매장은 뺀다", () => {
    const picks = pickWeekContents([
      { ...makeContent("1", "ATTRACTION"), everydayStore: true },
      { ...makeContent("2", "ATTRACTION"), everydayStore: false },
    ]);

    expect(picks.map((c) => c.id)).toEqual(["2"]);
  });

  it("종류별로 한 곳씩 돌아가며 두 곳까지만 고르고 종류 없는 곳은 뒤에 둔다", () => {
    const picks = pickWeekContents([
      makeContent("1", "FOOD"),
      makeContent("2", "FOOD"),
      makeContent("3", "FOOD"),
      makeContent("4", "NATURE"),
      makeContent("5"),
      makeContent("6"),
      makeContent("7"),
    ]);

    expect(picks.map((c) => c.id)).toEqual(["4", "1", "5", "2", "6"]);
  });

  it("자연, 음식, 문화, 축제, 관광지, 체험 순으로 먼저 고른다", () => {
    const categories: ContentCategory[] = [
      "EXPERIENCE",
      "ATTRACTION",
      "FESTIVAL",
      "CULTURE",
      "FOOD",
      "NATURE",
    ];

    const picks = pickWeekContents(
      categories.map((category) => makeContent(category, category)),
    );

    expect(picks.map((c) => c.id)).toEqual([
      "NATURE",
      "FOOD",
      "CULTURE",
      "FESTIVAL",
      "ATTRACTION",
      "EXPERIENCE",
    ]);
  });

  it("최대 여섯 곳을 고른다", () => {
    const categories: ContentCategory[] = [
      "FOOD",
      "NATURE",
      "CULTURE",
      "FESTIVAL",
    ];
    const contents = categories.flatMap((category) => [
      makeContent(`${category}-1`, category),
      makeContent(`${category}-2`, category),
    ]);

    expect(pickWeekContents(contents)).toHaveLength(6);
  });
});

describe("townOf", () => {
  it.each([
    ["경상남도 하동군 화개면 탑리", "화개면"],
    ["경상남도 하동군 하동읍 읍내리", "하동읍"],
    ["경상북도 영주시 휴천동 1", "휴천동"],
    ["경상북도 예천군", ""],
    ["", ""],
  ])("'%s'의 읍·면·동은 '%s'이다", (address, town) => {
    expect(townOf(address)).toBe(town);
  });
});
