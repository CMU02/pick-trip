import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BASKET_MAP_KEY } from "@/lib/memberHint";
import { mockViewport } from "@/test/viewport";

import { resetNarrowBasketMap, useBasketMapFold } from "./useBasketMapFold";

let setWidth: (width: number) => void;
const attribute = () => document.documentElement.dataset.basketMap;
const saved = () => localStorage.getItem(BASKET_MAP_KEY);

function setup(width: number) {
  setWidth(width);
  return renderHook(() => useBasketMapFold()).result;
}

beforeEach(() => {
  setWidth = mockViewport(1440);
  localStorage.clear();
  delete document.documentElement.dataset.basketMap;
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("useBasketMapFold", () => {
  it.each([
    [1440, false],
    [1024, false],
    [1023, true],
    [768, true],
    [390, true],
  ])("고른 것이 없으면 %ipx에서 접힘은 %s다", (width, isFolded) => {
    const result = setup(width);

    expect(result.current).toMatchObject({ isReady: true, isFolded });
    expect(attribute()).toBe(isFolded ? "folded" : "open");
    expect(saved()).toBeNull();
  });

  it("768px 이상에서 고른 것은 기억하고 다음에도 쓴다", () => {
    const result = setup(820);

    act(() => result.current.toggle());
    expect(result.current.isFolded).toBe(false);
    expect(attribute()).toBe("open");
    expect(saved()).toBe("open");

    act(() => result.current.toggle());
    expect(result.current.isFolded).toBe(true);
    expect(saved()).toBe("folded");

    act(() => setWidth(1440));
    expect(result.current.isFolded).toBe(true);
  });

  it("768px 미만은 기억한 것과 관계없이 접힌 채 시작하고, 연 것을 기억하지 않는다", () => {
    localStorage.setItem(BASKET_MAP_KEY, "open");
    const result = setup(390);
    expect(result.current.isFolded).toBe(true);

    act(() => result.current.toggle());
    expect(result.current.isFolded).toBe(false);
    act(() => result.current.toggle());
    expect(result.current.isFolded).toBe(true);
    expect(saved()).toBe("open");
  });

  it("고른 것이 없으면 창 너비를 따라간다", () => {
    const result = setup(1440);

    act(() => setWidth(900));
    expect(result.current.isFolded).toBe(true);
    act(() => setWidth(1200));
    expect(result.current.isFolded).toBe(false);
    act(() => setWidth(390));
    expect(result.current.isFolded).toBe(true);
  });

  it("첫 그리기 전에 스크립트가 정한 값을 이어받는다", () => {
    document.documentElement.dataset.basketMap = "folded";

    expect(setup(1440).current.isFolded).toBe(true);
  });

  it("두 곳에서 써도 같은 값이다", () => {
    const first = setup(1440);
    const second = renderHook(() => useBasketMapFold()).result;

    act(() => first.current.toggle());

    expect(second.current.isFolded).toBe(true);
  });

  it("넓은 화면에서는 접고 펴도 스크롤을 옮기지 않는다", () => {
    const result = setup(1440);
    vi.stubGlobal("scrollY", 300);

    act(() => result.current.toggle());
    act(() => result.current.toggle());

    expect(window.scrollTo).not.toHaveBeenCalled();
  });

  it("휴대폰에서 연 지도는 넓은 화면으로 바뀌면 앞의 스크롤을 잊는다", () => {
    localStorage.setItem(BASKET_MAP_KEY, "open");
    const result = setup(390);
    vi.stubGlobal("scrollY", 300);
    act(() => result.current.toggle());

    act(() => setWidth(1440));
    act(() => result.current.toggle());

    expect(result.current.isFolded).toBe(true);
    expect(window.scrollTo).not.toHaveBeenCalled();
  });

  it("휴대폰에서 연 지도가 넓어지며 접혀도 앞의 스크롤로 튀지 않는다", () => {
    const result = setup(390);
    vi.stubGlobal("scrollY", 300);
    act(() => result.current.toggle());

    act(() => setWidth(820));

    expect(result.current.isFolded).toBe(true);
    expect(window.scrollTo).not.toHaveBeenCalled();
  });

  it("화면을 떠날 때 되돌리는 것은 768px 미만뿐이다", () => {
    localStorage.setItem(BASKET_MAP_KEY, "folded");
    const result = setup(820);
    act(() => result.current.toggle());
    act(() => resetNarrowBasketMap());
    expect(result.current.isFolded).toBe(false);

    act(() => setWidth(390));
    act(() => result.current.toggle());
    act(() => resetNarrowBasketMap());
    expect(result.current.isFolded).toBe(true);
    expect(window.scrollTo).not.toHaveBeenCalled();
  });

  it("저장소를 쓸 수 없어도 접고 펼 수 있다", () => {
    const blocked = () => {
      throw new Error("blocked");
    };
    vi.stubGlobal("localStorage", { getItem: blocked, setItem: blocked });
    const result = setup(1440);
    expect(result.current.isFolded).toBe(false);

    act(() => result.current.toggle());

    expect(result.current.isFolded).toBe(true);
  });
});
