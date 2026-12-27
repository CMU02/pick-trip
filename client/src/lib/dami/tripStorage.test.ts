import { beforeEach, describe, expect, it, vi } from "vitest";

import { EMPTY_TRIP } from "@/lib/dami/snapshot";
import type { DamiTrip } from "@/types/dami";
import {
  claimTrip,
  clearTrip,
  loadTrips,
  saveTrips,
  type Trips,
} from "./tripStorage";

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
const both = (value: DamiTrip): Trips => ({ trip: value, basketTrip: value });
const EMPTY = both(EMPTY_TRIP);

const owner = () => localStorage.getItem(OWNER_KEY);

beforeEach(() => {
  clearTrip();
  localStorage.clear();
});

describe("loadTrips", () => {
  it("저장한 여행을 그대로 읽는다", () => {
    saveTrips(both(trip), null);
    expect(loadTrips(TODAY)).toEqual(both(trip));
  });

  it("담이가 보는 값이 비어 있어도 바구니가 보는 값을 따로 읽는다", () => {
    const trips = { trip: EMPTY_TRIP, basketTrip: trip };
    saveTrips(trips, "uid-1");
    expect(loadTrips(TODAY)).toEqual(trips);
    expect(owner()).toBe("uid-1");
  });

  it("출발일이 지났으면 두 값 모두 날짜와 그날의 출발 시각만 비운다", () => {
    saveTrips(both(trip), null);
    expect(loadTrips("2026-12-27")).toEqual(
      both({ ...trip, tripDate: null, departTime: null }),
    );

    saveTrips({ trip: EMPTY_TRIP, basketTrip: trip }, null);
    expect(loadTrips("2026-12-27").basketTrip).toEqual({
      ...trip,
      tripDate: null,
      departTime: null,
    });
  });

  it("날짜 없이 정한 출발 시각은 그대로 둔다", () => {
    const undated = both({ ...trip, tripDate: null });
    saveTrips(undated, null);
    expect(loadTrips(TODAY)).toEqual(undated);
  });

  it.each([
    ["없으면", null],
    ["JSON이 아니면", "{"],
    ["모양이 다르면", '{"region":"SEOUL"}'],
  ])("%s 빈 여행이다", (_, stored) => {
    if (stored !== null) localStorage.setItem(KEY, stored);
    expect(loadTrips(TODAY)).toEqual(EMPTY);
  });

  it("예전 모양에는 companionNote를 null로 채운다", () => {
    const { companionNote: _note, ...old } = trip;
    localStorage.setItem(KEY, JSON.stringify(old));
    expect(loadTrips(TODAY)).toEqual(both({ ...trip, companionNote: null }));
  });

  it("하나만 저장하던 때의 값이면 바구니도 그 조건을 이어 쓴다", () => {
    localStorage.setItem(KEY, JSON.stringify(trip));
    expect(loadTrips(TODAY)).toEqual(both(trip));
  });

  it("바구니가 보는 값만 읽을 수 없으면 담이가 보는 값으로 채운다", () => {
    localStorage.setItem(
      KEY,
      JSON.stringify({ ...trip, basketTrip: { region: "SEOUL" } }),
    );
    expect(loadTrips(TODAY)).toEqual(both(trip));
  });
});

describe("saveTrips", () => {
  it("주인을 함께 적고, 주인을 모르면 앞서 적은 주인을 둔다", () => {
    saveTrips(both(trip), "uid-1");
    expect(owner()).toBe("uid-1");

    saveTrips(both({ ...trip, region: "YEONGJU" }), null);
    expect(owner()).toBe("uid-1");
  });

  it("둘 다 비었을 때만 주인까지 지운다", () => {
    saveTrips({ trip: { ...EMPTY_TRIP }, basketTrip: trip }, "uid-1");
    expect(localStorage).toHaveLength(2);

    saveTrips(both({ ...EMPTY_TRIP }), "uid-1");
    expect(localStorage).toHaveLength(0);
  });
});

describe("claimTrip", () => {
  it("비로그인으로 정한 여행은 이어받는다", () => {
    saveTrips(both(trip), null);
    claimTrip("uid-1");
    expect(loadTrips(TODAY)).toEqual(both(trip));
    expect(owner()).toBe("uid-1");
  });

  it("이 회원의 여행은 그대로 둔다", () => {
    saveTrips(both(trip), "uid-1");
    claimTrip("uid-1");
    expect(loadTrips(TODAY)).toEqual(both(trip));
    expect(owner()).toBe("uid-1");
  });

  it("다른 회원의 여행이면 둘 다 비운다", () => {
    saveTrips({ trip: EMPTY_TRIP, basketTrip: trip }, "uid-1");
    claimTrip("uid-2");
    expect(loadTrips(TODAY)).toEqual(EMPTY);
    expect(owner()).toBeNull();
  });

  it("빈 여행에는 주인을 적지 않는다", () => {
    claimTrip("uid-1");
    expect(owner()).toBeNull();

    // 그 뒤 비로그인으로 정한 여행은 다른 회원도 이어받는다.
    saveTrips(both(trip), null);
    claimTrip("uid-2");
    expect(loadTrips(TODAY)).toEqual(both(trip));
  });
});

it("비우면 여행과 주인이 모두 사라진다", () => {
  saveTrips({ trip: EMPTY_TRIP, basketTrip: trip }, "uid-1");
  clearTrip();
  expect(loadTrips(TODAY)).toEqual(EMPTY);
  expect(localStorage).toHaveLength(0);
});

describe("저장하지 못할 때", () => {
  it("저장소가 막혀 있어도 방금 정한 여행을 이 화면에서는 지킨다", () => {
    vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    expect(loadTrips(TODAY)).toEqual(EMPTY);

    const trips = { trip: EMPTY_TRIP, basketTrip: trip };
    saveTrips(trips, "uid-1");
    expect(loadTrips(TODAY)).toEqual(trips);
    claimTrip("uid-1");
    expect(loadTrips(TODAY)).toEqual(trips);
    claimTrip("uid-2");
    expect(loadTrips(TODAY)).toEqual(EMPTY);
  });

  it("옛 여행을 저장소에 남기지 않고, 다시 저장되면 저장된 것을 읽는다", () => {
    saveTrips(both(trip), "uid-1");
    const next = both({ ...trip, region: "YECHEON" });
    const full = vi
      .spyOn(Storage.prototype, "setItem")
      .mockImplementation(() => {
        throw new DOMException("full", "QuotaExceededError");
      });
    saveTrips(next, null);
    expect(localStorage).toHaveLength(0);
    expect(loadTrips(TODAY)).toEqual(next);

    full.mockRestore();
    saveTrips(next, null);
    expect(owner()).toBe("uid-1");
    localStorage.setItem(KEY, JSON.stringify(trip));
    expect(loadTrips(TODAY)).toEqual(both(trip));
  });
});
