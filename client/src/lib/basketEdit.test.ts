import { describe, expect, it } from "vitest";

import type { BasketItem } from "@/types/basket";
import type { Content } from "@/types/content";
import type { Region } from "@/types/region";

import {
  putBack,
  shownStay,
  stepStay,
  swapPlace,
  toggleStart,
  undoSwap,
} from "./basketEdit";

const content = (id: string, region: Region = "HADONG"): Content => ({
  id,
  name: id,
  region,
  imageUrl: null,
  address: "",
});
const item = (id: string, over: Partial<BasketItem> = {}): BasketItem => ({
  content: content(id),
  addedAt: 1,
  priority: null,
  desiredStayMinutes: null,
  ...over,
});
const ids = (items: BasketItem[]) => items.map((i) => i.content.id);
const startIds = (items: BasketItem[]) => ids(items.filter((i) => i.isStart));

describe("shownStay", () => {
  it("정한 값, 장소 기본값, 60분 순서로 보인다", () => {
    expect(shownStay(item("a", { desiredStayMinutes: 90 }), 120)).toBe(90);
    expect(shownStay(item("a"), 120)).toBe(120);
    expect(shownStay(item("a"), null)).toBe(60);
    expect(shownStay(item("a"))).toBe(60);
  });
});

describe("stepStay", () => {
  it("보이는 값에서 10분씩 움직이고 범위에서 멈춘다", () => {
    expect(stepStay(37, 1)).toBe(47);
    expect(stepStay(37, -1)).toBe(27);
    expect(stepStay(10, -1)).toBe(10);
    expect(stepStay(15, -1)).toBe(10);
    expect(stepStay(480, 1)).toBe(480);
    expect(stepStay(475, 1)).toBe(480);
  });
});

describe("toggleStart", () => {
  const items = [item("a", { isStart: true }), item("b"), item("c")];

  it("하나만 표시하고 순서는 그대로 둔다", () => {
    const next = toggleStart(items, "c");
    expect(startIds(next)).toEqual(["c"]);
    expect(ids(next)).toEqual(["a", "b", "c"]);
    expect(next[0]).toEqual(item("a"));
    expect(startIds(items)).toEqual(["a"]);
  });

  it("다시 누르면 푼다", () => {
    const next = toggleStart(items, "a");
    expect(startIds(next)).toEqual([]);
    expect("isStart" in next[0]).toBe(false);
  });

  it("없는 곳이면 지금 표시를 지킨다", () => {
    expect(toggleStart(items, "z")).toEqual(items);
  });
});

describe("swapPlace", () => {
  const items = [
    item("a"),
    item("b", { priority: "MUST", desiredStayMinutes: 90, isStart: true }),
    item("c"),
  ];

  it("자리와 우선순위는 잇고 출발 표시와 머무는 시간은 비운다", () => {
    const next = swapPlace(items, "b", content("x"));
    expect(ids(next)).toEqual(["a", "x", "c"]);
    expect(next[1]).toMatchObject({
      priority: "MUST",
      desiredStayMinutes: null,
    });
    expect(startIds(next)).toEqual([]);
  });

  it("그사이 빠졌거나 새 장소가 이미 담겨 있으면 그대로다", () => {
    expect(swapPlace(items, "z", content("x"))).toEqual(items);
    expect(swapPlace(items, "b", content("c"))).toEqual(items);
  });
});

describe("putBack", () => {
  const removed = item("b", { priority: "MUST", isStart: true });

  it("있던 자리에 그대로 되돌린다", () => {
    const next = putBack([item("a"), item("c")], removed, 1);
    expect(ids(next)).toEqual(["a", "b", "c"]);
    expect(next[1]).toEqual(removed);
    expect(putBack([], removed, 3)).toEqual([removed]);
  });

  it("이미 있거나 지역이 다르면 넣지 않는다", () => {
    const again = [item("a"), item("b")];
    expect(putBack(again, removed, 0)).toEqual(again);
    const moved = [item("y", { content: content("y", "YEONGJU") })];
    expect(putBack(moved, removed, 0)).toEqual(moved);
  });

  it("그사이 다른 곳을 출발지로 정했으면 출발 표시는 뺀다", () => {
    const next = putBack([item("a", { isStart: true })], removed, 1);
    expect(startIds(next)).toEqual(["a"]);
    expect(next[1].priority).toBe("MUST");
  });
});

describe("undoSwap", () => {
  const old = item("b", { desiredStayMinutes: 90, isStart: true });

  it("새 장소 자리에 옛 항목을 되돌린다", () => {
    const next = undoSwap([item("a"), item("x"), item("c")], "x", old);
    expect(ids(next)).toEqual(["a", "b", "c"]);
    expect(next[1]).toEqual(old);
  });

  it("새 장소가 이미 없거나 옛 장소를 다시 담았으면 그대로다", () => {
    const gone = [item("a"), item("c")];
    expect(undoSwap(gone, "x", old)).toEqual(gone);
    const both = [item("x"), item("b")];
    expect(undoSwap(both, "x", old)).toEqual(both);
  });

  it("그사이 다른 곳을 출발지로 정했으면 출발 표시는 뺀다", () => {
    const next = undoSwap([item("a", { isStart: true }), item("x")], "x", old);
    expect(startIds(next)).toEqual(["a"]);
  });
});
