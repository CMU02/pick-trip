import { beforeEach, describe, expect, it } from "vitest";

import type { Day } from "@/types/itinerary";
import { useTripEditStore } from "./tripEditStore";

const days = (name: string): Day[] => [{ dayId: name, dayIndex: 1, items: [] }];
const store = () => useTripEditStore.getState();

describe("tripEditStore", () => {
  beforeEach(() => store().reset());

  it("고치던 것이 있으면 다시 시작해도 그대로 둔다", () => {
    store().begin("a", days("처음"));
    store().change("a", () => days("고침"));

    store().begin("a", days("서버"));
    store().begin("b", days("다른 일정"));

    expect(store().edits).toEqual({
      a: days("고침"),
      b: days("다른 일정"),
    });
  });

  it("고치는 중이 아니면 바꾸지 않는다", () => {
    store().change("a", () => days("고침"));

    expect(store().edits).toEqual({});
  });

  it("그만두면 고치던 것을 주고, 되돌리면 이어진다", () => {
    store().begin("a", days("고침"));

    const dropped = store().discard("a");
    expect(dropped).toEqual(days("고침"));
    expect(store().edits).toEqual({});
    expect(store().discard("a")).toBeNull();

    store().restore("a", days("고침"));
    expect(store().edits).toEqual({ a: days("고침") });
  });

  it("저장하는 동안에는 그 일정만 바꾸거나 버리거나 되돌릴 수 없다", () => {
    store().begin("a", days("a"));
    store().begin("b", days("b"));
    expect(store().startSaving("a")).toBe(true);

    store().change("a", () => days("고침"));
    store().restore("a", days("고침"));
    expect(store().discard("a")).toBeNull();
    store().change("b", () => days("고침"));

    expect(store().edits).toEqual({ a: days("a"), b: days("고침") });
  });

  it("저장하는 중이면 또 시작하지 못하고, 끝나면 다시 할 수 있다", () => {
    store().begin("a", days("a"));

    expect(store().startSaving("a")).toBe(true);
    expect(store().startSaving("a")).toBe(false);
    store().endSaving("a", false);

    expect(store().startSaving("a")).toBe(true);
  });

  it("저장했을 때만 고친 것을 지운다", () => {
    store().begin("a", days("a"));
    store().startSaving("a");
    store().endSaving("a", false);
    expect(store()).toMatchObject({ edits: { a: days("a") }, saving: [] });

    store().startSaving("a");
    store().endSaving("a", true);
    expect(store()).toMatchObject({ edits: {}, saving: [] });
  });

  it("비운 뒤에 끝난 저장은 새로 고치던 것을 지우지 않는다", () => {
    store().begin("a", days("앞"));
    store().startSaving("a");
    store().reset();
    expect(store()).toMatchObject({ edits: {}, saving: [] });
    store().begin("a", days("뒤"));

    store().endSaving("a", true);

    expect(store().edits).toEqual({ a: days("뒤") });
  });
});
