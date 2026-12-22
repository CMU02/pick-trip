import type { BasketItem } from "@/types/basket";
import type { DamiContent, DamiPlace } from "@/types/dami";

import { buildMapPins } from "./mapPins";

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

const place = (id: string, lat?: number, lng?: number): DamiPlace => ({
  content: content(id, lat, lng),
  reason: "",
});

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

describe("buildMapPins", () => {
  it("담이 장소부터 번호를 붙이고 나머지 바구니 장소는 이어서 붙인다", () => {
    const pins = buildMapPins({
      numbered: [place("a"), place("b")],
      basket: [item(plain("c")), item(content("b")), item(content("d"))],
      coords: new Map([["c", { lat: 35.2, lng: 127.8 }]]),
    });

    expect(pins.map((p) => [p.label, p.contentId, p.inBasket])).toEqual([
      ["1", "a", false],
      ["2", "b", true],
      ["3", "c", true],
      ["4", "d", true],
    ]);
  });

  it("좌표가 없거나 무효인 곳은 빼되 번호는 당기지 않는다", () => {
    const pins = buildMapPins({
      numbered: [place("a", 0, 0), place("b")],
      basket: [item(plain("c")), item(plain("d"))],
      coords: new Map([
        ["c", null],
        ["d", { lat: 35.2, lng: 127.8 }],
      ]),
    });

    expect(pins.map((p) => [p.label, p.contentId])).toEqual([
      ["2", "b"],
      ["4", "d"],
    ]);
  });
});
