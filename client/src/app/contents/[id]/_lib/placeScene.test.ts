import { describe, expect, it } from "vitest";

import type { Content, ContentDetail } from "@/types/content";

import { buildPlaceScene } from "./placeScene";

const here = {
  id: "1",
  name: "가탄마을",
  region: "HADONG",
  latitude: 35.2,
  longitude: 127.6,
} as ContentDetail;

const near = (id: string, latitude = 35.3): Content => ({
  id,
  name: `가까운 곳 ${id}`,
  region: "HADONG",
  imageUrl: null,
  address: "",
  latitude,
  longitude: 127.7,
});

describe("buildPlaceScene", () => {
  it("가까운 곳을 받기 전에는 이곳만 이름과 함께 놓는다", () => {
    const scene = buildPlaceScene(here, [], new Set());

    expect(scene).toMatchObject({
      owner: "place",
      pins: [{ content: here, number: null, isCurrent: true, hasName: true }],
      fit: { key: "1", points: [{ lat: 35.2, lng: 127.6 }] },
    });
  });

  it("가까운 곳을 받으면 이름과 함께 더하고 모두 보이게 맞춘다", () => {
    const scene = buildPlaceScene(here, [near("2"), near("3")], new Set(["3"]));

    expect(scene?.pins.map((pin) => pin.content.id)).toEqual(["1", "2", "3"]);
    expect(scene?.pins.map((pin) => pin.isInBasket)).toEqual([
      false,
      false,
      true,
    ]);
    expect(scene?.pins[1]).toMatchObject({ hasName: true, number: null });
    expect(scene?.pins[1]).not.toHaveProperty("isCurrent");
    expect(scene?.fit?.key).toBe("1:near");
    expect(scene?.fit?.points).toHaveLength(3);
  });

  it("좌표가 잘못된 가까운 곳은 핀을 만들지 않는다", () => {
    const scene = buildPlaceScene(here, [near("2", 0)], new Set());

    expect(scene?.pins).toHaveLength(1);
    expect(scene?.fit?.key).toBe("1");
  });

  it("이곳의 좌표가 없으면 장면이 없다", () => {
    expect(
      buildPlaceScene({ ...here, latitude: 0 }, [near("2")], new Set()),
    ).toBeNull();
  });
});
