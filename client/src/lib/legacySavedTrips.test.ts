import { afterEach, describe, expect, it, vi } from "vitest";

import { dropLegacySavedTrips } from "./legacySavedTrips";

describe("dropLegacySavedTrips", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it("옛 목록을 회원별 것까지 모두 지우고 다른 기록은 둔다", () => {
    localStorage.setItem("pick-trip-saved-itineraries", "[]");
    localStorage.setItem("pick-trip-saved-itineraries:uid-1", "[]");
    localStorage.setItem("pick-trip-saved-itineraries:uid-2", "[]");
    localStorage.setItem("pick-trip-basket", "[]");

    dropLegacySavedTrips();

    expect(Object.keys(localStorage)).toEqual(["pick-trip-basket"]);
  });

  it("저장소를 쓸 수 없어도 던지지 않는다", () => {
    localStorage.setItem("pick-trip-saved-itineraries", "[]");
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new DOMException("막힘", "SecurityError");
    });

    expect(dropLegacySavedTrips).not.toThrow();
  });
});
