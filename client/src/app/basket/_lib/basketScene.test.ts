import { describe, expect, it } from "vitest";

import type { BasketItem } from "@/types/basket";

import { buildBasketScene } from "./basketScene";

const item = (id: string, over: Partial<BasketItem> = {}): BasketItem => ({
  content: {
    id,
    name: `장소 ${id}`,
    region: "HADONG",
    imageUrl: null,
    address: "",
  },
  addedAt: 1,
  priority: null,
  desiredStayMinutes: null,
  ...over,
});
const coords = new Map([
  ["1", { lat: 35.1, lng: 127.7 }],
  ["3", { lat: 35.2, lng: 127.8 }],
]);

describe("buildBasketScene", () => {
  it("담은 순서대로 번호를 붙이고, 좌표 없는 곳도 번호는 차지한다", () => {
    const { owner, pins } = buildBasketScene(
      [item("1"), item("2"), item("3")],
      coords,
      false,
    );

    expect(owner).toBe("basket");
    expect(pins.map(({ content, number }) => [content.id, number])).toEqual([
      ["1", 1],
      ["3", 3],
    ]);
    expect(pins[1]).toMatchObject({
      isInBasket: true,
      status: "바구니 3번째",
      lat: 35.2,
      lng: 127.8,
    });
  });

  it("우선순위나 시간을 바꿔도 지도를 다시 맞추지 않고, 장소가 바뀌면 맞춘다", () => {
    const keyOf = (items: BasketItem[]) =>
      buildBasketScene(items, coords, false).fit?.key;
    const before = keyOf([item("1"), item("3")]);

    expect(
      keyOf([
        item("1", { priority: "MUST", desiredStayMinutes: 30 }),
        item("3", { isStart: true }),
      ]),
    ).toBe(before);
    expect(keyOf([item("1")])).not.toBe(before);
  });

  it("좌표를 다시 물어 받으면 그곳까지 보이게 맞춘다", () => {
    const items = [item("1"), item("2")];
    const before = buildBasketScene(items, coords, false).fit?.key;
    const found = new Map(coords).set("2", { lat: 35.3, lng: 127.9 });

    expect(buildBasketScene(items, found, false).fit?.key).not.toBe(before);
  });

  it("좌표를 찾는 동안에는 맞추지 않는다", () => {
    const items = [item("1"), item("2")];

    expect(buildBasketScene(items, coords, true).fit).toBeNull();
    expect(buildBasketScene(items, coords, false).fit?.points).toHaveLength(1);
  });
});
