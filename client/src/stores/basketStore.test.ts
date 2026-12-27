import { beforeEach, describe, expect, it, vi } from "vitest";

import type { BasketItem } from "@/types/basket";

import { latestBasketItems, useBasketStore } from "./basketStore";

const KEY = "pick-trip-basket";
const item = (id: string): BasketItem => ({
  content: { id, name: id, region: "HADONG", imageUrl: null, address: "" },
  addedAt: 1,
  priority: null,
  desiredStayMinutes: null,
});
const store = (...items: BasketItem[]) =>
  localStorage.setItem(KEY, JSON.stringify(items));

describe("latestBasketItems", () => {
  beforeEach(() => {
    localStorage.clear();
    useBasketStore.setState({ items: [], hydrated: false });
  });

  it("아직 읽지 않았으면 읽는다", () => {
    store(item("a"));
    expect(latestBasketItems()).toEqual([item("a")]);
    expect(useBasketStore.getState().hydrated).toBe(true);
  });

  it("다른 탭이 바꾼 값과 맞춘다", () => {
    useBasketStore.getState().hydrate();
    store(item("a"), { ...item("b"), isStart: true });
    expect(latestBasketItems()).toEqual([
      item("a"),
      { ...item("b"), isStart: true },
    ]);
    localStorage.removeItem(KEY);
    expect(latestBasketItems()).toEqual([]);
  });

  it("바뀐 것이 없으면 같은 배열이다", () => {
    useBasketStore.getState().hydrate();
    useBasketStore.getState().save([item("a")]);
    const { items } = useBasketStore.getState();
    expect(latestBasketItems()).toBe(items);
  });

  it("저장소를 읽을 수 없으면 이 탭의 값을 준다", () => {
    useBasketStore.setState({ items: [item("a")], hydrated: true });
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("막힘");
    });
    expect(latestBasketItems()).toEqual([item("a")]);
    vi.restoreAllMocks();
  });
});
