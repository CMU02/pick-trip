import { beforeEach, describe, expect, it, vi } from "vitest";

import { EMPTY_TRIP } from "@/lib/dami/snapshot";
import type { DamiTrip } from "@/types/dami";
import { claimTrip, clearTrip, loadTrip, saveTrip } from "./tripStorage";

const KEY = "pick-trip-trip";
const OWNER_KEY = "pick-trip-trip-owner";
const TODAY = "2026-12-26";

const trip: DamiTrip = {
  region: "HADONG",
  tripDate: { startDate: TODAY, nights: 1 },
  companion: null,
  companionNote: "친구들과",
  styles: ["LESS_WALKING"],
  travelModes: ["CAR"],
  departTime: "10:00",
};

const owner = () => localStorage.getItem(OWNER_KEY);

beforeEach(() => {
  clearTrip();
  localStorage.clear();
});

describe("loadTrip", () => {
  it("저장한 여행을 그대로 읽는다", () => {
    saveTrip(trip, null);
    expect(loadTrip(TODAY)).toEqual(trip);
  });

  it("출발일이 지났으면 날짜와 그날의 출발 시각만 비운다", () => {
    saveTrip(trip, null);
    expect(loadTrip("2026-12-27")).toEqual({
      ...trip,
      tripDate: null,
      departTime: null,
    });
  });

  it("날짜 없이 정한 출발 시각은 그대로 둔다", () => {
    const undated = { ...trip, tripDate: null };
    saveTrip(undated, null);
    expect(loadTrip(TODAY)).toEqual(undated);
  });

  it.each([
    ["없으면", null],
    ["JSON이 아니면", "{"],
    ["모양이 다르면", '{"region":"SEOUL"}'],
  ])("%s 빈 여행이다", (_, stored) => {
    if (stored !== null) localStorage.setItem(KEY, stored);
    expect(loadTrip(TODAY)).toEqual(EMPTY_TRIP);
  });

  it("예전 모양에는 companionNote를 null로 채운다", () => {
    const { companionNote: _note, ...old } = trip;
    localStorage.setItem(KEY, JSON.stringify(old));
    expect(loadTrip(TODAY).companionNote).toBeNull();
  });
});

describe("saveTrip", () => {
  it("주인을 함께 적고, 주인을 모르면 앞서 적은 주인을 둔다", () => {
    saveTrip(trip, "uid-1");
    expect(owner()).toBe("uid-1");

    saveTrip({ ...trip, region: "YEONGJU" }, null);
    expect(owner()).toBe("uid-1");
  });

  it("빈 여행이면 주인도 지운다", () => {
    saveTrip(trip, "uid-1");
    saveTrip({ ...EMPTY_TRIP }, "uid-1");
    expect(localStorage).toHaveLength(0);
  });
});

describe("claimTrip", () => {
  it("비로그인으로 정한 여행은 이어받는다", () => {
    saveTrip(trip, null);
    claimTrip("uid-1");
    expect(loadTrip(TODAY)).toEqual(trip);
    expect(owner()).toBe("uid-1");
  });

  it("이 회원의 여행은 그대로 둔다", () => {
    saveTrip(trip, "uid-1");
    claimTrip("uid-1");
    expect(loadTrip(TODAY)).toEqual(trip);
    expect(owner()).toBe("uid-1");
  });

  it("다른 회원의 여행이면 비운다", () => {
    saveTrip(trip, "uid-1");
    claimTrip("uid-2");
    expect(loadTrip(TODAY)).toEqual(EMPTY_TRIP);
    expect(owner()).toBeNull();
  });

  it("빈 여행에는 주인을 적지 않는다", () => {
    claimTrip("uid-1");
    expect(owner()).toBeNull();

    // 그 뒤 비로그인으로 정한 여행은 다른 회원도 이어받는다.
    saveTrip(trip, null);
    claimTrip("uid-2");
    expect(loadTrip(TODAY)).toEqual(trip);
  });
});

it("비우면 여행과 주인이 모두 사라진다", () => {
  saveTrip(trip, "uid-1");
  clearTrip();
  expect(loadTrip(TODAY)).toEqual(EMPTY_TRIP);
  expect(localStorage).toHaveLength(0);
});

describe("저장하지 못할 때", () => {
  it("저장소가 막혀 있어도 방금 정한 여행을 이 화면에서는 지킨다", () => {
    vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    expect(loadTrip(TODAY)).toEqual(EMPTY_TRIP);

    saveTrip(trip, "uid-1");
    expect(loadTrip(TODAY)).toEqual(trip);
    claimTrip("uid-1");
    expect(loadTrip(TODAY)).toEqual(trip);
    claimTrip("uid-2");
    expect(loadTrip(TODAY)).toEqual(EMPTY_TRIP);
  });

  it("옛 여행을 저장소에 남기지 않고, 다시 저장되면 저장된 것을 읽는다", () => {
    saveTrip(trip, "uid-1");
    const next: DamiTrip = { ...trip, region: "YECHEON" };
    const full = vi
      .spyOn(Storage.prototype, "setItem")
      .mockImplementation(() => {
        throw new DOMException("full", "QuotaExceededError");
      });
    saveTrip(next, null);
    expect(localStorage).toHaveLength(0);
    expect(loadTrip(TODAY)).toEqual(next);

    full.mockRestore();
    saveTrip(next, null);
    expect(owner()).toBe("uid-1");
    localStorage.setItem(KEY, JSON.stringify(trip));
    expect(loadTrip(TODAY)).toEqual(trip);
  });
});
