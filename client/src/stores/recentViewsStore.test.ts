import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Content } from "@/types/content";

import { useRecentViewsStore } from "./recentViewsStore";

const STORAGE_KEY = "pick-trip-recent-views";
const OWNER_KEY = "pick-trip-recent-views-owner";

const content = (id: string) => ({ id, name: id }) as Content;
const store = () => useRecentViewsStore.getState();
const shownIds = () => store().items.map((v) => v.content.id);

describe("recentViewsStore", () => {
  beforeEach(() => {
    localStorage.clear();
    store().release();
    useRecentViewsStore.setState({ items: [], hydrated: false });
    store().hydrate();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("비회원이 본 것은 로그인하면 이어지고 주인이 남는다", () => {
    store().addView(content("a"));
    expect(localStorage.getItem(OWNER_KEY)).toBeNull();

    store().claim("u1");
    expect(shownIds()).toEqual(["a"]);
    expect(localStorage.getItem(OWNER_KEY)).toBe("u1");
  });

  it("다른 회원이 claim하면 지운다", () => {
    store().claim("u1");
    store().addView(content("a"));
    store().claim("u2");

    expect(shownIds()).toEqual([]);
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(localStorage.getItem(OWNER_KEY)).toBeNull();
  });

  it("release하면 지우고, 그 뒤 비회원이 본 것은 다시 쌓여 다음 회원에게 이어진다", () => {
    store().claim("u1");
    store().addView(content("a"));
    store().release();
    expect(shownIds()).toEqual([]);
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();

    store().addView(content("b"));
    store().claim("u2");
    expect(shownIds()).toEqual(["b"]);
  });

  it("같은 콘텐츠는 맨 앞으로 옮기고 10개까지만 남긴다", () => {
    for (let i = 0; i < 12; i++) store().addView(content(`${i}`));
    store().addView(content("5"));

    expect(shownIds()).toHaveLength(10);
    expect(shownIds()[0]).toBe("5");
  });

  it.each(["{깨짐", '{"a":1}', "[null,{}]"])(
    "손상된 값 %s은 빈 목록으로 본다",
    (raw) => {
      localStorage.setItem(STORAGE_KEY, raw);
      useRecentViewsStore.setState({ hydrated: false });
      store().hydrate();

      expect(shownIds()).toEqual([]);
    },
  );

  it("저장소를 쓸 수 없어도 오류 없이 동작한다", () => {
    for (const method of ["getItem", "setItem", "removeItem"] as const) {
      vi.spyOn(Storage.prototype, method).mockImplementation(() => {
        throw new Error("denied");
      });
    }

    store().addView(content("a"));
    expect(shownIds()).toEqual(["a"]);
    expect(() => store().claim("u1")).not.toThrow();
    expect(() => store().release()).not.toThrow();
    expect(shownIds()).toEqual([]);
  });
});
