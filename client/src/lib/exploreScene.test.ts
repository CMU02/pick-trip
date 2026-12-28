import { describe, expect, it } from "vitest";

import type { Content } from "@/types/content";

import { buildExploreScene } from "./exploreScene";

const place = (id: string, over: Partial<Content> = {}): Content => ({
  id,
  name: `장소${id}`,
  region: "HADONG",
  imageUrl: null,
  address: "",
  latitude: 35.1,
  longitude: 127.7,
  ...over,
});

const base = {
  places: [place("1"), place("2", { latitude: 35.2 })],
  found: [place("1"), place("2", { latitude: 35.2 })],
  isFoundKnown: true,
  basketIds: new Set<string>(),
  region: "HADONG",
  ids: [],
  keyword: "",
};

describe("buildExploreScene", () => {
  it("보이는 곳을 번호 없는 작은 핀으로 놓고, 담은 곳과 매장을 구분한다", () => {
    const { owner, pins } = buildExploreScene({
      ...base,
      places: [place("1"), place("2"), place("3", { everydayStore: true })],
      basketIds: new Set(["2"]),
    });

    expect(owner).toBe("explore");
    expect(
      pins.map(({ content, number, isInBasket, isFaint }) => [
        content.id,
        number,
        isInBasket,
        isFaint,
      ]),
    ).toEqual([
      ["1", null, false, undefined],
      ["2", null, true, undefined],
      ["3", null, false, true],
    ]);
  });

  it("직접 담은 매장은 흐리게 하지 않는다", () => {
    const { pins } = buildExploreScene({
      ...base,
      places: [place("3", { everydayStore: true })],
      basketIds: new Set(["3"]),
    });

    expect(pins[0].isFaint).toBeUndefined();
  });

  it("좌표가 없는 곳은 핀도 맞출 점도 없다", () => {
    const nowhere = [place("1", { latitude: undefined }), place("2")];
    const { pins, fit } = buildExploreScene({
      ...base,
      places: nowhere,
      found: nowhere,
    });

    expect(pins.map(({ content }) => content.id)).toEqual(["2"]);
    expect(fit?.points).toHaveLength(1);
  });

  it("종류로 거른 곳이 달라져도 맞출 곳은 그대로다", () => {
    const all = buildExploreScene(base);
    const some = buildExploreScene({ ...base, places: [place("1")] });

    expect(some.pins).toHaveLength(1);
    expect(some.fit).toEqual(all.fit);
  });

  it("지역, 테마, 검색어가 달라지면 새로 맞춘다", () => {
    const keys = [
      base,
      { ...base, region: "YEONGJU" },
      { ...base, ids: ["1", "2"] },
      { ...base, keyword: "녹차" },
    ].map((input) => buildExploreScene(input).fit?.key);

    expect(new Set(keys).size).toBe(4);
  });

  it("찾은 곳을 다 알기 전에는 맞출 점을 주지 않는다", () => {
    const { fit, pins } = buildExploreScene({ ...base, isFoundKnown: false });

    expect(fit?.points).toEqual([]);
    expect(pins).toHaveLength(2);
  });
});
