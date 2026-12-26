import type { BasketItem } from "@/types/basket";
import type { DamiContent, DamiPlace } from "@/types/dami";

import { buildScenePins, countInView } from "./mapPins";

const content = (id: string, latitude = 35.1, longitude = 127.7) =>
  ({
    id,
    name: `장소 ${id}`,
    region: "HADONG",
    imageUrl: null,
    address: "",
    latitude,
    longitude,
  }) satisfies DamiContent;

const place = (
  id: string,
  {
    lat,
    lng,
    reason = "",
  }: { lat?: number; lng?: number; reason?: string } = {},
): DamiPlace => ({ content: content(id, lat, lng), reason });

const item = (c: BasketItem["content"]): BasketItem => ({
  content: c,
  addedAt: 0,
  priority: null,
  desiredStayMinutes: null,
});

const plain = (id: string) => ({
  id,
  name: `장소 ${id}`,
  region: "HADONG" as const,
  imageUrl: null,
  address: "",
});

const EMPTY = {
  numbered: [],
  basket: [],
  places: [],
  coords: new Map(),
};

describe("buildScenePins", () => {
  it("추천에만 번호를 붙이고, 담은 곳과 지역 장소는 겹치지 않게 작은 핀으로 넣는다", () => {
    const pins = buildScenePins({
      numbered: [place("a", { reason: "걷기 좋아요" }), place("b")],
      basket: [item(plain("c")), item(content("b")), item(content("d"))],
      places: [content("a"), content("d"), content("e")],
      coords: new Map([["c", { lat: 35.2, lng: 127.8 }]]),
    });

    expect(pins.map((p) => [p.content.id, p.number, p.isInBasket])).toEqual([
      ["a", 1, false],
      ["b", 2, true],
      ["c", null, true],
      ["d", null, true],
      ["e", null, false],
    ]);
    expect(pins[0].reason).toBe("걷기 좋아요");
    expect(pins[1]).not.toHaveProperty("reason");
    expect(pins[2]).toMatchObject({ lat: 35.2, lng: 127.8 });
  });

  it("좌표가 없거나 무효인 추천은 빼되 번호는 차지한다", () => {
    const pins = buildScenePins({
      ...EMPTY,
      numbered: [place("a", { lat: 0, lng: 0 }), place("b")],
      basket: [item(plain("c"))],
      coords: new Map([["c", null]]),
    });

    expect(pins.map((p) => [p.content.id, p.number])).toEqual([["b", 2]]);
  });

  it("좌표 없이 담긴 곳은 지역 장소의 좌표를 쓴다", () => {
    const pins = buildScenePins({
      ...EMPTY,
      basket: [item(plain("e"))],
      places: [content("e", 35.3, 127.9)],
    });

    expect(pins).toHaveLength(1);
    expect(pins[0]).toMatchObject({ lat: 35.3, lng: 127.9, isInBasket: true });
  });
});

describe("countInView", () => {
  it("보이는 범위 안의 곳만 센다", () => {
    const view = { south: 35, west: 127, north: 36, east: 128 };
    const inside = { lat: 35.5, lng: 127.5 };
    expect(
      countInView(
        [inside, { lat: 36, lng: 128 }, { lat: 36.1, lng: 127.5 }],
        view,
      ),
    ).toBe(2);
  });
});
