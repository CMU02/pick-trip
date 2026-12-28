import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BASKET_MAP_KEY, EXPLORE_MAP_KEY } from "@/lib/memberHint";
import { mockViewport } from "@/test/viewport";

import { type FoldRoute, resetNarrowMap, useMapFold } from "./useMapFold";

let setWidth: (width: number) => void;
const attribute = () => document.documentElement.dataset.basketMap;
const saved = () => localStorage.getItem(BASKET_MAP_KEY);

function setup(width: number) {
  setWidth(width);
  return renderHook(() => useMapFold("basket")).result;
}

beforeEach(() => {
  setWidth = mockViewport(1440);
  localStorage.clear();
  for (const name of ["basketMap", "exploreMap", "placeMap"]) {
    delete document.documentElement.dataset[name];
  }
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("useMapFold 바구니", () => {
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
    const second = renderHook(() => useMapFold("basket")).result;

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
    act(() => resetNarrowMap("basket"));
    expect(result.current.isFolded).toBe(false);

    act(() => setWidth(390));
    act(() => result.current.toggle());
    act(() => resetNarrowMap("basket"));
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

describe("useMapFold 탐색과 상세", () => {
  const render = (route: FoldRoute, width: number) => {
    setWidth(width);
    return renderHook(() => useMapFold(route)).result;
  };
  const { dataset } = document.documentElement;

  it.each([
    ["explore", 1440, false],
    ["explore", 768, false],
    ["explore", 767, true],
    ["place", 1440, false],
    ["place", 768, false],
    ["place", 767, true],
  ] as const)(
    "%s의 처음 값은 %ipx에서 접힘이 %s다",
    (route, width, isFolded) => {
      expect(render(route, width).current).toMatchObject({
        isReady: true,
        isFolded,
      });
      expect(dataset[`${route}Map`]).toBe(isFolded ? "folded" : "open");
    },
  );

  it("탐색은 768px 이상에서 고른 것만, 바구니와 따로 기억한다", () => {
    const explore = render("explore", 820);
    act(() => explore.current.toggle());
    expect(explore.current.isFolded).toBe(true);
    expect(localStorage.getItem(EXPLORE_MAP_KEY)).toBe("folded");
    expect(saved()).toBeNull();

    act(() => setWidth(390));
    act(() => explore.current.toggle());
    expect(explore.current.isFolded).toBe(false);
    expect(localStorage.getItem(EXPLORE_MAP_KEY)).toBe("folded");

    act(() => setWidth(1440));
    expect(explore.current.isFolded).toBe(true);
  });

  it("상세는 768px 이상에서 접을 수 없고, 연 것도 기억하지 않는다", () => {
    const place = render("place", 1440);
    act(() => place.current.toggle());
    expect(place.current.isFolded).toBe(false);
    expect(dataset.placeMap).toBe("open");

    act(() => setWidth(390));
    expect(place.current.isFolded).toBe(true);
    act(() => place.current.toggle());
    expect(place.current.isFolded).toBe(false);
    expect(localStorage).toHaveLength(0);
  });

  it("휴대폰에서 돌려줄 스크롤과 초점은 화면마다 따로다", () => {
    const explore = render("explore", 390);
    const place = render("place", 390);
    const [first, second] = [0, 1].map(() =>
      document.body.appendChild(document.createElement("button")),
    );
    first.focus();
    vi.stubGlobal("scrollY", 640);
    act(() => explore.current.toggle());

    second.focus();
    vi.stubGlobal("scrollY", 120);
    act(() => place.current.toggle());
    act(() => place.current.toggle());
    expect(window.scrollTo).toHaveBeenLastCalledWith(0, 120);
    expect(second).toHaveFocus();
    expect(explore.current.isFolded).toBe(false);

    act(() => explore.current.toggle());
    expect(window.scrollTo).toHaveBeenLastCalledWith(0, 640);
    expect(first).toHaveFocus();
    first.remove();
    second.remove();
  });

  it("누른 버튼이 새로 그려졌으면 새 버튼으로 초점을 옮긴다", () => {
    const explore = render("explore", 390);
    const makeButton = () => {
      const button = document.createElement("button");
      button.dataset.slot = "map-fab";
      return document.body.appendChild(button);
    };
    const before = makeButton();
    before.focus();
    act(() => explore.current.toggle());

    // 지도를 연 채 상세에 다녀왔다.
    before.remove();
    const after = makeButton();
    act(() => explore.current.toggle());

    expect(after).toHaveFocus();
    after.remove();
  });

  it("한 화면의 지도를 되돌려도 다른 화면은 그대로다", () => {
    const explore = render("explore", 390);
    const place = render("place", 390);
    act(() => explore.current.toggle());
    act(() => place.current.toggle());

    act(() => resetNarrowMap("place"));

    expect(place.current.isFolded).toBe(true);
    expect(explore.current.isFolded).toBe(false);
    expect(window.scrollTo).not.toHaveBeenCalled();
  });
});
