import { describe, expect, it } from "vitest";
import type {
  DamiPart,
  DamiPartOf,
  DamiPlace,
  DamiReply,
  DamiSurface,
} from "@/types/dami";
import { EMPTY_TRIP } from "./snapshot";
import {
  companionAction,
  dateAction,
  fillJosa,
  formatMinutes,
  formatTripRange,
  nextDateSelection,
  placeCardPlaces,
  replyLayout,
  tripTitle,
  withEulReul,
} from "./surfaceRules";

const place = (id: string): DamiPlace => ({
  content: {
    id,
    name: `장소${id}`,
    region: "HADONG",
    imageUrl: null,
    address: "",
    latitude: 35,
    longitude: 127,
  },
  reason: `이유${id}`,
});
const card = (placeIds: string[]): DamiPartOf<"PlaceCard"> => ({
  kind: "PlaceCard",
  id: "c1",
  placeIds,
});
const compare = (a: string, b: string): DamiPart => ({
  kind: "PlaceCompare",
  id: "c2",
  placeIds: [a, b],
  recommendId: null,
  reason: null,
});
const surface = (parts: DamiPart[], placeIds: string[] = []): DamiSurface => ({
  surfaceId: "dami-1",
  parts,
  places: Object.fromEntries(placeIds.map((id) => [id, place(id)])),
  compareFacts: {},
});
const reply = (places: string[], s: DamiSurface | null): DamiReply => ({
  text: "안녕",
  mood: "neutral",
  places: places.map(place),
  actions: [],
  suggestions: [],
  missing: [],
  readyToPlan: false,
  conditions: null,
  companionNote: null,
  surface: s,
});
const fixedIds = (r: DamiReply) =>
  replyLayout(r).fixedPlaces.map((p) => p.content.id);

describe("replyLayout", () => {
  it("surface가 없으면 고정 화면을 그대로 쓴다", () => {
    const r = reply(["1", "2"], null);
    expect(replyLayout(r)).toEqual({
      fixedPlaces: r.places,
      showBlockPlanButton: true,
      showFixedPlanButton: true,
      showSuggestions: true,
    });
  });

  it("부품이 그린 장소만 고정 목록에서 뺀다", () => {
    expect(
      fixedIds(
        reply(["1", "2", "3", "4"], surface([compare("2", "3")], ["2", "3"])),
      ),
    ).toEqual(["1", "4"]);
    expect(
      fixedIds(reply(["1", "2", "3"], surface([card(["1", "9"])], ["1"]))),
    ).toEqual(["2", "3"]);
    expect(
      fixedIds(
        reply(
          ["1", "2", "3"],
          surface([card(["1"]), compare("2", "3")], ["1", "2", "3"]),
        ),
      ),
    ).toEqual([]);
  });

  it("일정 만들기 버튼은 한 번만 보인다", () => {
    const withCard = replyLayout(
      reply(["1", "2"], surface([card(["1"])], ["1", "2"])),
    );
    expect(withCard.showBlockPlanButton).toBe(true);
    expect(withCard.showFixedPlanButton).toBe(false);
    expect(
      replyLayout(reply(["1"], surface([card(["9"])]))).showFixedPlanButton,
    ).toBe(true);
    const primary = replyLayout(
      reply(["1"], surface([{ kind: "PrimaryButton", id: "b" }])),
    );
    expect(primary.showBlockPlanButton).toBe(false);
    expect(primary.showFixedPlanButton).toBe(false);
  });

  it("AskDami가 있으면 추천 문장을 숨긴다", () => {
    const ask: DamiPart = {
      kind: "AskDami",
      id: "a",
      question: "?",
      userMessage: "?",
    };
    expect(replyLayout(reply([], surface([ask]))).showSuggestions).toBe(false);
  });
});

describe("placeCardPlaces", () => {
  it("placeIds 순서를 지키고 모르는 id는 건너뛴다", () => {
    expect(
      placeCardPlaces(surface([], ["1", "2"]), card(["2", "constructor", "1"])),
    ).toEqual([place("2"), place("1")]);
  });
});

describe("nextDateSelection", () => {
  const today = "2027-05-01";
  const tap = (start: string | null, tapped: string) =>
    nextDateSelection(start, tapped, today);

  it("첫 탭은 시작일, 두 번째 탭은 범위 적용", () => {
    expect(tap(null, "2027-05-01")).toEqual({
      pendingStart: "2027-05-01",
      apply: null,
    });
    expect(tap("2027-05-01", "2027-05-03")).toEqual({
      pendingStart: null,
      apply: { startDate: "2027-05-01", nights: 2 },
    });
    expect(tap("2027-05-02", "2027-05-02").apply?.nights).toBe(0);
    expect(tap("2027-05-01", "2027-05-31").apply?.nights).toBe(30);
  });

  it("앞 날이거나 30박을 넘으면 새 시작일", () => {
    expect(tap("2027-05-05", "2027-05-03").pendingStart).toBe("2027-05-03");
    expect(tap("2027-05-01", "2027-06-01")).toEqual({
      pendingStart: "2027-06-01",
      apply: null,
    });
  });

  it("지난 날은 무시하고 지난 시작일은 버린다", () => {
    expect(tap("2027-05-02", "2027-04-30")).toEqual({
      pendingStart: "2027-05-02",
      apply: null,
    });
    expect(tap("2027-04-30", "2027-04-29").pendingStart).toBeNull();
    expect(tap("2027-04-30", "2027-05-03")).toEqual({
      pendingStart: "2027-05-03",
      apply: null,
    });
  });
});

describe("부품 조작 action", () => {
  it("날짜와 동행을 서버 action 모양으로 만든다", () => {
    expect(dateAction({ startDate: "2027-05-01", nights: 2 })).toMatchObject({
      type: "SET_TRIP_DATE",
      startDate: "2027-05-01",
      nights: 2,
      companion: null,
    });
    expect(companionAction("WITH_KIDS")).toMatchObject({
      type: "SET_COMPANION",
      companion: "WITH_CHILD",
      startDate: null,
    });
  });
});

describe("문구", () => {
  it("여행 날짜 범위", () => {
    expect(formatTripRange({ startDate: "2027-01-09", nights: 1 })).toBe(
      "1월 9일(토) → 1월 10일(일) · 1박 2일",
    );
    expect(formatTripRange({ startDate: "2027-01-09", nights: 0 })).toBe(
      "1월 9일(토) · 당일치기",
    );
    expect(formatTripRange({ startDate: "2027-04-30", nights: 2 })).toBe(
      "4월 30일(금) → 5월 2일(일) · 2박 3일",
    );
  });

  it("대화 머리글", () => {
    const tripDate = { startDate: "2027-01-09", nights: 0 };
    expect(
      tripTitle({ ...EMPTY_TRIP, tripDate, companion: "WITH_KIDS" }, "HADONG"),
    ).toEqual({ title: "하동 당일치기", detail: "아이와 함께" });
    expect(
      tripTitle({ ...EMPTY_TRIP, companionNote: "친구들과" }, "HADONG").detail,
    ).toBe("친구들과");
    expect(tripTitle(EMPTY_TRIP, "HADONG").title).toBe("하동 여행");
    expect(
      tripTitle({ ...EMPTY_TRIP, tripDate: { ...tripDate, nights: 1 } }, null)
        .title,
    ).toBe("1박 2일 여행");
    expect(tripTitle(EMPTY_TRIP, null)).toEqual({
      title: "새 여행",
      detail: null,
    });
  });

  it("분과 조사", () => {
    expect(formatMinutes(90)).toBe("1시간 30분");
    expect(formatMinutes(0)).toBe("0분");
    expect(withEulReul("화개장터")).toBe("화개장터를");
    expect(withEulReul("의신마을")).toBe("의신마을을");
    expect(withEulReul("BBQ")).toBe("BBQ를");
  });

  it.each([
    ["부석사 [유네스코 세계유산]", "을"],
    ["덕산서원(영주)", "를"],
    ["소수서원 (영주) ", "를"],
    ["카페 “봄”", "을"],
    ["찻집, 산.", "을"],
    ["카페(B)", "를"],
    ["카페 24", "를"],
    ["[]", "를"],
    ["", "를"],
  ])("이름이 괄호나 문장부호로 끝나면 그 앞 글자를 본다: %s", (name, josa) => {
    expect(withEulReul(name)).toBe(`${name}${josa}`);
  });

  it.each([
    [
      "구성공원은(는) 붐빕니다. 김영남손짜장을(를) 먼저",
      "구성공원은 붐빕니다. 김영남손짜장을 먼저",
    ],
    [
      "쌍계사은(는) 붐빕니다. 부석사을(를) 먼저",
      "쌍계사는 붐빕니다. 부석사를 먼저",
    ],
    [
      "부석사 [유네스코 세계유산]은(는) 쉬어요.",
      "부석사 [유네스코 세계유산]은 쉬어요.",
    ],
    ["덕산서원(영주)은(는) 쉬어요.", "덕산서원(영주)는 쉬어요."],
    [
      "카페 B은(는) 붐빕니다. 카페 24을(를) 먼저",
      "카페 B는 붐빕니다. 카페 24를 먼저",
    ],
    [
      "'부석사'에서 '회룡포(예천)'까지 약 60km",
      "'부석사'에서 '회룡포(예천)'까지 약 60km",
    ],
  ])("서버가 함께 적은 조사만 앞말에 맞게 바꾼다: %s", (text, filled) => {
    expect(fillJosa(text)).toBe(filled);
  });
});
