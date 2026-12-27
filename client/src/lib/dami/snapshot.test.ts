import { describe, expect, it } from "vitest";
import type { BasketItem } from "@/types/basket";
import type { Content } from "@/types/content";
import type { DamiSnapshot, DamiTrip } from "@/types/dami";
import type { Region } from "@/types/region";
import {
  applyStep,
  diffSnapshots,
  droppedByRegion,
  EMPTY_TRIP,
  missingForPlan,
  sameSnapshot,
  tripRegionOf,
} from "./snapshot";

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
const snap = (
  trip: Partial<DamiTrip> = {},
  basket: BasketItem[] = [],
): DamiSnapshot => ({
  trip: {
    ...EMPTY_TRIP,
    region: "HADONG",
    tripDate: { startDate: "2026-12-20", nights: 1 },
    ...trip,
  },
  basket,
});

describe("tripRegionOf", () => {
  it("여행 조건, 없으면 바구니 첫 장소의 지역", () => {
    expect(tripRegionOf(snap({ region: "YECHEON" }, [item("a")]))).toBe(
      "YECHEON",
    );
    expect(tripRegionOf(snap({ region: null }, [item("a")]))).toBe("HADONG");
    expect(tripRegionOf(snap({ region: null }))).toBeNull();
  });
});

describe("applyStep", () => {
  it("지역을 바꾸면 다른 지역 장소만 빼고 출발 시각을 비운다", () => {
    const s = snap({ departTime: "09:00" }, [
      item("a"),
      item("b", { content: content("b", "YEONGJU") }),
    ]);
    const next = applyStep(s, { kind: "region", region: "YEONGJU" });
    expect(next.trip).toMatchObject({ region: "YEONGJU", departTime: null });
    expect(next.basket.map((i) => i.content.id)).toEqual(["b"]);
    expect(droppedByRegion(s, "YEONGJU")).toBe(1);
    expect(s.basket).toHaveLength(2);
  });

  it("날짜를 바꾸면 출발 시각을 비운다", () => {
    const tripDate = { startDate: "2026-12-24", nights: 2 };
    const a = applyStep(snap({ departTime: "09:00" }), {
      kind: "tripDate",
      tripDate,
    });
    expect(a.trip).toMatchObject({ tripDate, departTime: null });
    expect(
      applyStep(a, { kind: "departTime", time: "10:00" }).trip.departTime,
    ).toBe("10:00");
  });

  it("동행·스타일·이동수단을 바꾼다", () => {
    const s = snap();
    expect(
      applyStep(s, { kind: "companion", companion: "WITH_KIDS" }).trip
        .companion,
    ).toBe("WITH_KIDS");
    expect(
      applyStep(s, { kind: "styles", styles: ["FOOD_FOCUSED"] }).trip.styles,
    ).toEqual(["FOOD_FOCUSED"]);
    expect(
      applyStep(s, { kind: "travelModes", modes: ["CAR"] }).trip.travelModes,
    ).toEqual(["CAR"]);
  });

  it("지역을 비우면 출발 시각도 비우고 바구니는 둔다", () => {
    const s = snap({ departTime: "09:00" }, [item("a")]);
    const next = applyStep(s, { kind: "clearRegion" });
    expect(next.trip).toEqual({ ...s.trip, region: null, departTime: null });
    expect(next.basket).toEqual(s.basket);
  });

  it("날짜를 비우면 출발 시각도 비운다", () => {
    const s = snap({ departTime: "09:00" });
    expect(applyStep(s, { kind: "clearTripDate" }).trip).toEqual({
      ...s.trip,
      tripDate: null,
      departTime: null,
    });
  });

  it("고를 말에 없는 동행을 적어 두고 지운다", () => {
    const noted = applyStep(snap(), {
      kind: "companionNote",
      note: "친구들과",
    });
    expect(noted.trip.companionNote).toBe("친구들과");
    expect(
      applyStep(noted, { kind: "companionNote", note: null }).trip
        .companionNote,
    ).toBeNull();
  });

  it("동행을 고르거나 빼면 적어 둔 동행도 비운다", () => {
    const s = snap({ companionNote: "친구들과" });
    for (const companion of ["WITH_KIDS", null] as const)
      expect(applyStep(s, { kind: "companion", companion }).trip).toMatchObject(
        { companion, companionNote: null },
      );
  });

  it("동행이 있으면 적어 둘 동행을 받지 않는다", () => {
    const s = snap({ companion: "WITH_KIDS" });
    expect(applyStep(s, { kind: "companionNote", note: "친구들과" })).toEqual(
      s,
    );
  });

  it("담기는 이미 있는 곳과 겹친 곳을 건너뛴다", () => {
    const next = applyStep(
      snap({}, [item("a")]),
      { kind: "addPlaces", contentIds: ["a", "c"] },
      [content("a"), content("c"), content("c")],
    );
    expect(next.basket.map((i) => i.content.id)).toEqual(["a", "c"]);
    expect(next.basket[1]).toMatchObject({
      priority: null,
      desiredStayMinutes: null,
    });
    expect(next.basket[1].addedAt).toBeGreaterThan(1);
  });

  it("빼기·우선순위·머무는 시간은 대상만 바꾼다", () => {
    const s = snap({}, [item("a"), item("b")]);
    expect(
      applyStep(s, { kind: "removePlaces", contentIds: ["a"] }).basket,
    ).toEqual([item("b")]);
    const p = applyStep(s, {
      kind: "priority",
      contentIds: ["a"],
      priority: "MUST",
    });
    const t = applyStep(p, {
      kind: "stayMinutes",
      contentIds: ["b"],
      minutes: 90,
    });
    expect(t.basket.map((i) => [i.priority, i.desiredStayMinutes])).toEqual([
      ["MUST", null],
      [null, 90],
    ]);
  });
});

describe("sameSnapshot", () => {
  const a = snap({ styles: ["FOOD_FOCUSED", "LESS_WALKING"] }, [item("a")]);

  it("담은 시각과 스타일 순서는 보지 않는다", () => {
    expect(
      sameSnapshot(
        a,
        snap({ styles: ["LESS_WALKING", "FOOD_FOCUSED"] }, [
          item("a", { addedAt: 9 }),
        ]),
      ),
    ).toBe(true);
  });

  it("조건이나 바구니가 다르면 다르다", () => {
    const { trip, basket } = a;
    for (const other of [
      { trip: { ...trip, region: null }, basket },
      { trip: { ...trip, tripDate: null }, basket },
      {
        trip: { ...trip, tripDate: { startDate: "2026-12-21", nights: 1 } },
        basket,
      },
      { trip: { ...trip, departTime: "09:00" }, basket },
      { trip: { ...trip, companionNote: "친구들과" }, basket },
      { trip, basket: [] },
      { trip, basket: [item("a", { priority: "MUST" })] },
      { trip, basket: [item("a", { isStart: true })] },
    ])
      expect(sameSnapshot(a, other)).toBe(false);
  });
});

describe("diffSnapshots", () => {
  it("날짜·출발 시각·머무는 시간", () => {
    const before = snap({}, [item("최참판댁")]);
    const after = snap(
      { tripDate: { startDate: "2026-12-20", nights: 2 }, departTime: "10:00" },
      [item("최참판댁", { desiredStayMinutes: 120 })],
    );
    expect(diffSnapshots(before, after)).toEqual([
      {
        label: "여행 날짜",
        before: "12월 20일 출발 · 1박 2일",
        after: "12월 20일 출발 · 2박 3일",
      },
      { label: "첫째 날 출발", before: "정하지 않음", after: "10:00" },
      { label: "최참판댁 머무는 시간", before: "기본", after: "2시간" },
    ]);
    expect(diffSnapshots(before, before)).toEqual([]);
  });

  it("연도가 다르면 연도를 붙인다", () => {
    const [row] = diffSnapshots(
      snap(),
      snap({ tripDate: { startDate: "2027-01-02", nights: 0 } }),
    );
    expect(row.before).toBe("2026년 12월 20일 출발 · 1박 2일");
    expect(row.after).toBe("2027년 1월 2일 출발 · 당일치기");
  });

  it("지역·동행·스타일·이동수단", () => {
    expect(
      diffSnapshots(
        snap(),
        snap({
          region: "YEONGJU",
          companion: "WITH_KIDS",
          styles: ["LESS_WALKING"],
          travelModes: ["CAR"],
        }),
      ),
    ).toEqual([
      { label: "지역", before: "하동", after: "영주" },
      { label: "동행", before: "정하지 않음", after: "아이와 함께" },
      { label: "스타일", before: "정하지 않음", after: "걷기 적게" },
      { label: "이동수단", before: "정하지 않음", after: "자동차" },
    ]);
  });

  it("고른 동행이 없으면 적어 둔 동행을 보여 준다", () => {
    const noted = snap({ companionNote: "친구들과" });
    expect(diffSnapshots(snap(), noted)).toEqual([
      { label: "동행", before: "정하지 않음", after: "친구들과" },
    ]);
    expect(diffSnapshots(noted, snap({ companion: "WITH_KIDS" }))).toEqual([
      { label: "동행", before: "친구들과", after: "아이와 함께" },
    ]);
  });

  it("바구니 지역과 같은 지역을 정하면 지역 줄이 없다", () => {
    const basket = [item("a")];
    expect(
      diffSnapshots(snap({ region: null }, basket), snap({}, basket)),
    ).toEqual([]);
  });

  it("정하지 않은 우선순위는 가면 좋음으로 본다", () => {
    expect(
      diffSnapshots(
        snap({}, [item("x", { priority: "MUST" })]),
        snap({}, [item("x")]),
      ),
    ).toEqual([{ label: "x 우선순위", before: "꼭 가기", after: "가면 좋음" }]);
    expect(
      diffSnapshots(
        snap({}, [item("x")]),
        snap({}, [item("x", { priority: "SHOULD" })]),
      ),
    ).toEqual([]);
  });

  it("이름이 비면 id를 쓴다", () => {
    const blank = { ...content("x"), name: "  " };
    const [row] = diffSnapshots(
      snap({}, [item("x", { content: blank })]),
      snap({}, [item("x", { content: blank, priority: "MUST" })]),
    );
    expect(row.label).toBe("x 우선순위");
  });

  it("바구니 개수가 같으면 빼고 담은 수를 붙인다", () => {
    expect(
      diffSnapshots(snap({}, [item("a")]), snap({}, [item("a"), item("b")])),
    ).toEqual([{ label: "바구니", before: "1곳", after: "2곳" }]);
    expect(diffSnapshots(snap({}, [item("a")]), snap({}, [item("c")]))).toEqual(
      [{ label: "바구니", before: "1곳", after: "1곳 (1곳 빼고 1곳 담음)" }],
    );
  });
});

describe("missingForPlan", () => {
  it("빠진 조건을 알려 준다", () => {
    expect(missingForPlan({ trip: EMPTY_TRIP, basket: [] })).toEqual([
      "REGION",
      "TRIP_DATE",
      "PLACES",
    ]);
    expect(missingForPlan(snap({}, [item("a"), item("b")]))).toEqual([]);
  });

  it("여행 지역의 장소만 센다", () => {
    const other = item("b", { content: content("b", "YEONGJU") });
    expect(missingForPlan(snap({}, [item("a"), other]))).toEqual(["PLACES"]);
  });
});
