import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { SavedItinerarySummary } from "@/types/itinerary";

import {
  readAllSavedItineraryIds,
  useSavedItinerariesStore,
} from "./savedItinerariesStore";

const LEGACY = "pick-trip-saved-itineraries";
const keyOf = (uid: string) => `${LEGACY}:${uid}`;

function summary(id: string, savedAt = 1000): SavedItinerarySummary {
  return {
    itineraryId: id,
    title: id,
    region: "HADONG",
    travelDate: "2026-08-01",
    duration: 1,
    savedAt,
  };
}

const store = () => useSavedItinerariesStore.getState();
const shownIds = () => store().items.map((i) => i.itineraryId);
const storedIds = (key: string) =>
  (
    JSON.parse(localStorage.getItem(key) ?? "[]") as SavedItinerarySummary[]
  ).map((i) => i.itineraryId);
const seed = (key: string, items: unknown) =>
  localStorage.setItem(key, JSON.stringify(items));

describe("savedItinerariesStore", () => {
  beforeEach(() => {
    localStorage.clear();
    useSavedItinerariesStore.setState({
      items: [],
      hydrated: false,
      uid: null,
      releasedUid: null,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("claim 전에는 비어 있고 아직 모르는 상태다", () => {
    seed(LEGACY, [summary("a")]);

    expect(shownIds()).toEqual([]);
    expect(store().hydrated).toBe(false);
  });

  it("claim하면 그 회원의 목록을 불러온다", () => {
    seed(keyOf("u1"), [summary("a")]);
    seed(keyOf("u2"), [summary("b")]);
    store().claim("u1");

    expect(shownIds()).toEqual(["a"]);
    expect(store().hydrated).toBe(true);
  });

  it("다른 탭에서 저장한 일정을 옛 목록으로 덮어쓰지 않는다", () => {
    store().claim("u1");
    store().add(summary("a", 1));
    seed(keyOf("u1"), [summary("b", 2), summary("a", 1)]);
    store().remove("a");

    expect(storedIds(keyOf("u1"))).toEqual(["b"]);
    expect(shownIds()).toEqual(["b"]);
  });

  it("저장소에 쓰지 못한 일정도 다음 변경 때 사라지지 않는다", () => {
    store().claim("u1");
    vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => {
      throw new Error("가득 참");
    });
    store().add(summary("a", 1));
    store().add(summary("b", 2));

    expect(storedIds(keyOf("u1"))).toEqual(["b", "a"]);
  });

  it("release는 화면만 비우고 다시 로그인하면 돌아온다", () => {
    store().claim("u1");
    store().add(summary("a"));
    store().release();

    expect(shownIds()).toEqual([]);
    expect(store().hydrated).toBe(false);
    store().claim("u1");
    expect(shownIds()).toEqual(["a"]);
  });

  it("다른 회원이 claim하면 앞 목록이 남지 않는다", () => {
    store().claim("u1");
    store().add(summary("a"));
    store().claim("u2");

    expect(shownIds()).toEqual([]);
    expect(storedIds(keyOf("u1"))).toEqual(["a"]);
  });

  it("옛 목록은 처음 claim한 회원이 합쳐 이어받고 옛 키를 지운다", () => {
    seed(keyOf("u1"), [summary("a", 1), summary("b", 3)]);
    seed(LEGACY, [summary("a", 1), summary("c", 2)]);
    store().claim("u1");

    expect(shownIds()).toEqual(["b", "c", "a"]);
    expect(storedIds(keyOf("u1"))).toEqual(["b", "c", "a"]);
    expect(localStorage.getItem(LEGACY)).toBeNull();
  });

  it("새 키에 쓰지 못하면 옛 키를 남긴다", () => {
    seed(LEGACY, [summary("a")]);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    store().claim("u1");

    expect(shownIds()).toEqual(["a"]);
    expect(localStorage.getItem(LEGACY)).not.toBeNull();
  });

  it("같은 회원을 다시 claim해도 메모리의 최신 변경이 남는다", () => {
    store().claim("u1");
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    store().add(summary("a"));
    store().claim("u1");

    expect(shownIds()).toEqual(["a"]);
  });

  it.each(["{깨짐", '{"a":1}', "null", '[null,1,"x"]'])(
    "손상된 값 %s은 빈 목록으로 본다",
    (raw) => {
      localStorage.setItem(keyOf("u1"), raw);
      localStorage.setItem(LEGACY, raw);
      store().claim("u1");

      expect(shownIds()).toEqual([]);
    },
  );

  it("저장소를 읽지 못해도 claim이 실패하지 않는다", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("denied");
    });

    expect(() => store().claim("u1")).not.toThrow();
    expect(shownIds()).toEqual([]);
  });

  it("옛 키를 지우지 못해도 목록은 보인다", () => {
    seed(LEGACY, [summary("a")]);
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new Error("denied");
    });
    store().claim("u1");

    expect(shownIds()).toEqual(["a"]);
  });

  it("claim 전에 담은 일정은 옛 키에 남아 다음 claim 때 이어진다", () => {
    store().add(summary("a"));
    expect(shownIds()).toEqual([]);

    store().claim("u1");
    expect(shownIds()).toEqual(["a"]);
  });

  it("로그아웃 뒤에 끝난 저장은 직전 회원의 목록에 남는다", () => {
    store().claim("u1");
    store().release();
    store().release();
    store().add(summary("a"));
    store().claim("u2");
    expect(shownIds()).toEqual([]);

    store().claim("u1");
    expect(shownIds()).toEqual(["a"]);
  });

  it("remove는 지금 회원의 목록에서 지운다", () => {
    store().claim("u1");
    store().add(summary("a"));
    store().remove("a");

    expect(shownIds()).toEqual([]);
    expect(storedIds(keyOf("u1"))).toEqual([]);
  });

  it("모든 회원의 저장 id를 읽고, 저장소 오류에는 빈 목록을 준다", () => {
    seed(keyOf("u1"), [summary("a")]);
    seed(LEGACY, [summary("b")]);
    seed("other", [summary("c")]);
    expect(readAllSavedItineraryIds().sort()).toEqual(["a", "b"]);

    vi.spyOn(Storage.prototype, "key").mockImplementation(() => {
      throw new Error("denied");
    });
    expect(readAllSavedItineraryIds()).toEqual([]);
  });
});
