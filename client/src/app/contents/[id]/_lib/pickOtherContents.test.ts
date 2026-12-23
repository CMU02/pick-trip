import { describe, expect, it } from "vitest";

import type { Content } from "@/types/content";

import { pickOtherContents } from "./pickOtherContents";

const list = (count: number): Content[] =>
  Array.from({ length: count }, (_, i) => ({
    id: String(i + 1),
    name: `콘텐츠 ${i + 1}`,
    region: "HADONG",
    imageUrl: null,
    address: "",
  }));

const ids = (contents: Content[]) => contents.map(({ id }) => id);

describe("pickOtherContents", () => {
  it("지금 콘텐츠의 바로 다음 6곳을 고른다", () => {
    expect(ids(pickOtherContents(list(10), "2"))).toEqual([
      "3",
      "4",
      "5",
      "6",
      "7",
      "8",
    ]);
  });

  it("끝에 닿으면 처음으로 돌아가고 자기 자신은 뺀다", () => {
    expect(ids(pickOtherContents(list(10), "8"))).toEqual([
      "9",
      "10",
      "1",
      "2",
      "3",
      "4",
    ]);
    expect(ids(pickOtherContents(list(4), "3"))).toEqual(["4", "1", "2"]);
  });

  it("목록에 없으면 앞에서 6곳을 고른다", () => {
    expect(ids(pickOtherContents(list(10), "없음"))).toEqual([
      "1",
      "2",
      "3",
      "4",
      "5",
      "6",
    ]);
  });

  it("목록이 비었거나 자기뿐이면 비어 있다", () => {
    expect(pickOtherContents([], "1")).toEqual([]);
    expect(pickOtherContents(list(1), "1")).toEqual([]);
  });
});
