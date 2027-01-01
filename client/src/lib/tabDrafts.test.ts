import { beforeEach, describe, expect, it, vi } from "vitest";

import { grantAiConsent } from "@/lib/aiConsent";
import { moveItem } from "@/lib/itineraryEdit";
import type { DraftPhase, DraftRequest } from "@/stores/itineraryDraftStore";
import type {
  Day,
  ItineraryGenerateResponse,
  ItineraryResponse,
  ItinerarySuggestion,
} from "@/types/itinerary";

const DRAFT = "pick-trip-draft:itinerary";
const VIEW = "pick-trip-draft:itinerary:1";
const EDITS = "pick-trip-draft:trip-edits";
const DAY_START = "pick-trip-draft:day-start";
const GENERATE_INTERRUPTED =
  "만드는 중에 화면이 새로 고쳐졌어요. 일정 만들기를 다시 눌러 주세요.";
const SAVE_INTERRUPTED =
  "저장하는 중에 화면이 새로 고쳐졌어요. 이미 저장됐을 수 있으니 내 일정을 먼저 확인해 주세요.";

const day = (dayIndex: number, ids: string[]): Day => ({
  dayId: `day-${dayIndex}`,
  dayIndex,
  items: ids.map((id, order) => ({
    itemId: `item-${id}`,
    contentId: id,
    title: id,
    order,
    reason: "",
    pinned: false,
    startTime: null,
    endTime: null,
  })),
});
const suggestion: ItinerarySuggestion = {
  type: "CONGESTION_REORDER",
  message: "",
  dayIndex: 1,
  contentId: "a",
  swapWithContentId: "b",
};
const variant = (travelMode: "CAR" | "TRANSIT", days: Day[]) => ({
  label: travelMode,
  travelMode,
  title: "하동 여행",
  days,
  adjustments: [],
  unplaced: [],
  metrics: {
    totalTravelMinutes: null,
    totalWalkingMinutes: null,
    totalTransitCost: null,
    placeCount: null,
    unavailableReasons: {},
  },
});
const carDays = [day(1, ["a", "b", "c"])];
const generated: ItineraryGenerateResponse = {
  title: "하동 여행",
  region: "HADONG",
  travelDate: "2026-08-01",
  duration: 1,
  days: carDays,
  adjustments: [],
  variants: [variant("CAR", carDays), variant("TRANSIT", [day(1, ["c"])])],
  suggestions: [suggestion],
};
const saved: ItineraryResponse = {
  itineraryId: "itinerary-1",
  title: "하동 여행",
  region: "HADONG",
  travelDate: "2026-08-01",
  duration: 1,
  lastModifiedAt: "2026-08-01T00:00:00Z",
  days: carDays,
};
const request: DraftRequest = {
  region: "HADONG",
  startDate: "2026-08-01",
  nights: 1,
  companions: ["WITH_KIDS"],
  options: { travelModes: ["CAR"], dayStartTimes: ["10:00", null] },
  items: [
    {
      content: {
        id: "a",
        name: "쌍계사",
        region: "HADONG",
        imageUrl: null,
        address: "",
      },
      addedAt: 1,
      priority: "MUST",
      desiredStayMinutes: 90,
    },
  ],
};

let notices: typeof import("@/stores/noticeStore");
let itinerary: typeof import("@/stores/itineraryDraftStore");
let trips: typeof import("@/stores/tripEditStore")["useTripEditStore"];
let starts: typeof import("@/stores/dayStartStore")["useDayStartStore"];

// 새로 고침은 모듈을 다시 읽는 것으로 흉내 낸다. 저장소만 남고 메모리는 비워진다.
async function openPage() {
  vi.resetModules();
  notices = await import("@/stores/noticeStore");
  itinerary = await import("@/stores/itineraryDraftStore");
  ({ useTripEditStore: trips } = await import("@/stores/tripEditStore"));
  ({ useDayStartStore: starts } = await import("@/stores/dayStartStore"));
}
const draft = () => itinerary.useItineraryDraftStore.getState();

/** 세션을 확인했다. 비회원이면 null이다. */
function claim(uid: string | null) {
  draft().claim(uid);
  trips.getState().claim(uid);
  starts.getState().claim(uid);
}
async function reloadAs(uid: string | null) {
  await openPage();
  claim(uid);
}
function finish(phase: DraftPhase) {
  draft().finish(draft().start(request), phase);
}
const preview = () => finish({ status: "preview", data: generated });
const moveUp = (id: string) =>
  draft().edit((days) => moveItem(days, "day-1", `item-${id}`, "up"));
const places = () =>
  itinerary.draftDays(draft())[0]?.items.map(({ contentId }) => contentId);
const notice = () => notices.useNoticeStore.getState().notice?.text;
const kept = (key: string) => JSON.parse(sessionStorage.getItem(key) ?? "null");

describe("새로 고침해도 남기기", () => {
  beforeEach(async () => {
    sessionStorage.clear();
    await openPage();
  });

  describe("만든 일정", () => {
    it("바꾼 순서와 고른 안, 보던 날, 닫은 제안까지 되살리고, 두 번 이어 고쳐도 남는다", async () => {
      claim("uid-1");
      preview();
      moveUp("b");
      draft().rejectSuggestion(suggestion);
      draft().chooseVariant(1);
      draft().selectDay(1);
      const { phase, closedSuggestions } = draft();
      const edited = JSON.parse(JSON.stringify(draft().edited));

      for (let i = 0; i < 2; i += 1) {
        await openPage();
        expect(draft().phase.status).toBe("idle");
        claim("uid-1");
        expect(draft()).toMatchObject({
          phase,
          request,
          edited,
          closedSuggestions,
          variantIndex: 1,
          selectedDay: 1,
        });
      }

      draft().chooseVariant(0);
      moveUp("c");
      await reloadAs("uid-1");
      expect(places()).toEqual(["b", "c", "a"]);
    });

    it("저장하지 못한 까닭도 남는다", async () => {
      claim("uid-1");
      const error = { message: "실패", code: "SERVER", traceId: "t-1" };
      finish({ status: "preview", data: generated, error });

      await reloadAs("uid-1");

      expect(draft().phase).toEqual({
        status: "preview",
        data: generated,
        error,
      });
    });

    it("저장하는 중이었으면 다시 저장할 수 있게 풀고 까닭을 적는다. 또 새로 고쳐도 남는다", async () => {
      claim("uid-1");
      preview();
      moveUp("b");
      draft().beginSave();

      for (let i = 0; i < 2; i += 1) {
        await reloadAs("uid-1");
        expect(draft().phase).toEqual({
          status: "preview",
          data: generated,
          error: { message: SAVE_INTERRUPTED },
        });
        expect(places()).toEqual(["b", "a", "c"]);
      }
      expect(draft().beginSave()).not.toBeNull();
    });

    it("저장을 마쳤으면 저장한 일정을 알 수 있다", async () => {
      claim("uid-1");
      preview();
      draft().chooseVariant(1);
      draft().beginSave();
      draft().finish(1, { status: "saved", data: saved });

      await reloadAs("uid-1");

      expect(draft().phase).toEqual({ status: "saved", data: saved });
    });

    it.each([
      ["같은 회원", "uid-1", true],
      // 무엇을 만들었는지는 담겨 있지 않아, 로그인이 풀렸어도 알린다.
      ["비회원", null, true],
      ["다른 회원", "uid-2", false],
    ])(
      "만드는 중이었으면 이어 만들지 않고, %s에게 한 번 알릴지: %s %s",
      async (_, uid, isTold) => {
        claim("uid-1");
        draft().start(request);
        expect(kept(DRAFT)).toEqual({
          version: 1,
          owner: "uid-1",
          phase: { status: "loading" },
        });

        await reloadAs(uid);
        expect(draft().phase.status).toBe("idle");
        expect(notice()).toBe(isTold ? GENERATE_INTERRUPTED : undefined);
        expect(sessionStorage).toHaveLength(0);

        notices.dismissNotice();
        claim(uid);
        await reloadAs(uid);
        expect(notice()).toBeUndefined();
      },
    );

    it("만들지 못했거나 비웠으면 남기지 않는다", () => {
      claim("uid-1");
      finish({ status: "error", error: { message: "실패" } });
      expect(sessionStorage).toHaveLength(0);

      preview();
      expect(sessionStorage).not.toHaveLength(0);
      draft().reset();
      expect(sessionStorage).toHaveLength(0);
    });

    it("날만 바꿔 보면 큰 일정은 다시 적지 않는다", () => {
      claim("uid-1");
      preview();
      const setItem = vi.spyOn(Storage.prototype, "setItem");

      draft().selectDay(1);

      expect(setItem.mock.calls.map(([key]) => key)).toEqual([VIEW]);
    });
  });

  it("저장한 일정을 고치던 것은 남고, 저장 중이라는 표시는 남지 않는다", async () => {
    claim("uid-1");
    trips.getState().begin("trip-1", carDays);
    trips.getState().change("trip-1", () => [day(1, ["c"])]);
    trips.getState().startSaving("trip-1");

    await reloadAs("uid-1");

    expect(trips.getState()).toMatchObject({
      edits: { "trip-1": [day(1, ["c"])] },
      saving: [],
    });
    trips.getState().startSaving("trip-1");
    trips.getState().endSaving("trip-1", true);
    expect(sessionStorage).toHaveLength(0);
  });

  it("둘째 날부터의 출발 시각이 어느 여행의 것인지와 함께 남는다", async () => {
    claim(null);
    starts.getState().set("HADONG|2026-08-01|2", [null, "10:00"]);

    await reloadAs(null);

    expect(starts.getState()).toMatchObject({
      tripKey: "HADONG|2026-08-01|2",
      times: [null, "10:00"],
    });
  });

  describe("주인", () => {
    function makeAll() {
      preview();
      trips.getState().begin("trip-1", carDays);
      starts.getState().set("여행", ["10:00"]);
    }
    function expectShown(isShown: boolean) {
      expect(draft().phase.status).toBe(isShown ? "preview" : "idle");
      expect(Object.keys(trips.getState().edits)).toHaveLength(isShown ? 1 : 0);
      expect(starts.getState().times).toHaveLength(isShown ? 1 : 0);
    }

    it("다른 회원에게는 보이지 않고 저장소에서도 지운다", async () => {
      claim("uid-1");
      makeAll();

      await reloadAs("uid-2");

      expectShown(false);
      expect(sessionStorage).toHaveLength(0);
    });

    it("비회원이 만든 것은 비회원에게도, 로그인한 회원에게도 이어지고 그 뒤로는 회원의 것이다", async () => {
      claim(null);
      makeAll();
      await reloadAs(null);
      expectShown(true);
      await reloadAs("uid-1");
      expectShown(true);

      await reloadAs(null);
      expectShown(false);
      await reloadAs("uid-2");
      expectShown(false);
    });

    it("누구인지 알기 전에 만든 것도 확인된 회원의 것이 된다", async () => {
      makeAll();
      claim("uid-1");

      await reloadAs("uid-2");

      expectShown(false);
    });

    it("세션이 풀린 뒤에 고쳐도 비회원의 것이 되지 않는다", async () => {
      claim("uid-1");
      makeAll();
      claim(null);
      moveUp("b");
      draft().selectDay(1);
      trips.getState().change("trip-1", () => [day(1, ["c"])]);
      starts.getState().set("여행", ["11:00"]);

      expect(
        [DRAFT, VIEW, EDITS, DAY_START].map((key) => kept(key).owner),
      ).toEqual(["uid-1", "uid-1", "uid-1", "uid-1"]);
      await reloadAs(null);
      expectShown(false);
    });

    it("비회원에게는 숨기고 남겨 두었다가 같은 회원이 돌아오면 되살린다", async () => {
      claim("uid-1");
      makeAll();
      moveUp("b");

      await reloadAs(null);
      expectShown(false);
      expect(itinerary.keptDraftStatus()).toBe("preview");
      // 새로 열지 않고 다른 탭에서 로그인했다.
      claim("uid-1");

      expectShown(true);
      expect(places()).toEqual(["b", "a", "c"]);
    });

    it("비회원이 새로 만들면 숨겨 둔 회원의 것을 덮는다", async () => {
      claim("uid-1");
      preview();
      await reloadAs(null);

      finish({ status: "loginPreview", data: generated });

      expect(kept(DRAFT)).toMatchObject({
        owner: null,
        phase: { status: "loginPreview" },
      });
    });

    it("로그아웃하면 저장소가 비고 다음 사람은 새 주인으로 시작한다", async () => {
      claim("uid-1");
      makeAll();

      draft().release();
      trips.getState().release();
      starts.getState().release();
      expect(sessionStorage).toHaveLength(0);
      expectShown(false);

      preview();
      expect(kept(DRAFT).owner).toBeNull();
    });

    it("로그아웃한 회원의 숨겨 둔 것만 지우고, 비회원의 것은 남긴다", async () => {
      const forget = () => {
        draft().forgetMember();
        trips.getState().forgetMember();
        starts.getState().forgetMember();
      };
      claim("uid-1");
      makeAll();
      await reloadAs(null);
      forget();
      expect(sessionStorage).toHaveLength(0);

      makeAll();
      forget();
      expectShown(true);
      await openPage();
      forget();
      claim(null);
      expectShown(true);
    });

    it("비우기만 하면 주인은 그대로다", () => {
      claim("uid-1");
      preview();
      draft().reset();
      preview();

      expect(kept(DRAFT).owner).toBe("uid-1");
    });

    it("앞 회원의 것이 화면에 남은 채 다른 회원이 되면 비운다", () => {
      claim("uid-1");
      makeAll();

      claim("uid-2");

      expectShown(false);
      expect(sessionStorage).toHaveLength(0);
      expect(draft().owner).toBe("uid-2");
    });
  });

  it("세션을 다시 확인해도 이 화면에서 바꾸거나 비운 것을 덮지 않는다", async () => {
    claim("uid-1");
    preview();
    const old = sessionStorage.getItem(DRAFT) ?? "";
    await reloadAs("uid-1");
    moveUp("b");
    sessionStorage.setItem(DRAFT, old);
    claim("uid-1");
    expect(places()).toEqual(["b", "a", "c"]);

    draft().reset();
    sessionStorage.setItem(DRAFT, old);
    claim("uid-1");
    expect(draft().phase.status).toBe("idle");
  });

  describe("저장소", () => {
    it("쓸 수 없으면 새로 고치기 전까지만 남는다", async () => {
      vi.spyOn(window, "sessionStorage", "get").mockImplementation(() => {
        throw new DOMException("blocked", "SecurityError");
      });
      claim("uid-1");
      preview();
      moveUp("b");
      trips.getState().begin("trip-1", carDays);
      starts.getState().set("여행", ["10:00"]);

      expect(places()).toEqual(["b", "a", "c"]);
      expect(itinerary.keptDraftStatus()).toBeNull();
      await reloadAs("uid-1");
      expect(draft().phase.status).toBe("idle");
      expect(() => draft().release()).not.toThrow();
    });

    it("자리가 모자라 적지 못하면 옛 일정을 남기지 않는다", async () => {
      claim("uid-1");
      preview();
      const setItem = vi
        .spyOn(Storage.prototype, "setItem")
        .mockImplementation(() => {
          throw new DOMException("full", "QuotaExceededError");
        });
      moveUp("b");
      expect(sessionStorage).toHaveLength(0);

      setItem.mockRestore();
      moveUp("c");
      await reloadAs("uid-1");
      expect(places()).toEqual(["b", "c", "a"]);
    });
  });

  // 서버가 비워 보낼 수 있는 칸. 저장한 일정의 title과 AI가 지은 title도 비어 올 수 있다.
  describe("서버가 비워 보낸 값이 있어도 버리지 않는다", () => {
    const answerWith = async (data: unknown) => {
      grantAiConsent();
      vi.doMock("@/services/apiClient", () => ({
        apiClient: {
          get: async () => ({ data }),
          post: async () => ({ data }),
        },
      }));
      return import("@/services/itineraryService");
    };
    const rawItem = {
      contentId: "a",
      title: null,
      order: 1,
      reason: null,
      startTime: null,
      endTime: null,
    };
    const rawDay = { dayIndex: 1, date: null, items: [rawItem] };
    const rawVariant = { label: "자동차", travelMode: "CAR", title: null };
    const nullMetrics = {
      totalTravelMinutes: null,
      totalWalkingMinutes: null,
      totalTransitCost: null,
      placeCount: null,
      unavailableReasons: { totalTransitCost: "UNKNOWN_TRAVEL_DISTANCE" },
    };
    const base = {
      title: null,
      region: "HADONG",
      travelDate: "2026-08-01",
      duration: 2,
    };

    it.each<[string, Record<string, unknown>]>([
      [
        "null",
        {
          ...base,
          days: [],
          adjustments: null,
          suggestions: null,
          variants: [
            {
              ...rawVariant,
              days: [
                {
                  ...rawDay,
                  totalTravelMinutes: null,
                  totalTravelKm: null,
                  dayNotes: null,
                  items: [{ ...rawItem, notes: null }],
                },
              ],
              adjustments: null,
              unplaced: null,
              metrics: nullMetrics,
            },
          ],
        },
      ],
      [
        "없음",
        { ...base, days: [], variants: [{ ...rawVariant, days: [rawDay] }] },
      ],
      ["안이 없음", { ...base, days: [rawDay] }],
      [
        "넣지 못한 곳의 이름과 바꿀 곳이 null",
        {
          ...base,
          days: [],
          adjustments: ["점심 시간을 맞췄어요"],
          suggestions: [{ ...suggestion, swapWithContentId: null }],
          variants: [
            {
              ...rawVariant,
              days: [],
              adjustments: [],
              unplaced: [
                {
                  contentId: "b",
                  title: null,
                  reasonCode: "CLOSED",
                  message: "여행 기간 동안 모두 휴무예요.",
                },
              ],
              metrics: nullMetrics,
            },
          ],
        },
      ],
    ])("만든 일정: %s", async (_, raw) => {
      const data = await (await answerWith(raw)).generateItinerary();
      claim("uid-1");
      // 화면이 만든 오류에는 code와 traceId가 없을 수 있다.
      const error = { message: "실패", code: undefined, traceId: undefined };
      finish({ status: "preview", data, error });

      await reloadAs("uid-1");

      expect(draft().phase).toEqual({
        status: "preview",
        data: JSON.parse(JSON.stringify(data)),
        error: { message: "실패" },
      });
    });

    it("저장한 일정과 그것을 고치던 것", async () => {
      const trip = await (
        await answerWith({
          itineraryId: "trip-1",
          title: null,
          region: null,
          travelDate: null,
          duration: null,
          lastModifiedAt: "2026-08-01T00:00:00",
          days: [
            {
              dayId: "d",
              dayIndex: 1,
              totalTravelMinutes: null,
              totalTravelKm: null,
              items: [
                {
                  ...rawItem,
                  itemId: "i",
                  pinned: false,
                  elevationGainMeters: 0,
                  inclinePenaltyMinutes: 0,
                },
              ],
            },
          ],
        })
      ).getItinerary("trip-1");
      claim("uid-1");
      trips.getState().begin("trip-1", trip.days);
      finish({ status: "saved", data: trip });

      await reloadAs("uid-1");

      expect(trips.getState().edits).toEqual({ "trip-1": trip.days });
      expect(draft().phase).toEqual({ status: "saved", data: trip });
    });
  });

  describe("깨졌거나 옛 모양이면 지운다", () => {
    type Json = Record<string, unknown>;
    const edit = (change: (value: Json) => void) => (text: string) => {
      const value = JSON.parse(text);
      change(value);
      return JSON.stringify(value);
    };
    const inData = (change: (data: Json) => void) =>
      edit((value) => change((value.phase as { data: Json }).data));
    const inVariant = (change: (first: Json) => void) =>
      inData((data) => change((data.variants as Json[])[0]));
    const inItem = (change: (item: Json) => void) =>
      inVariant((first) =>
        change((first.days as { items: Json[] }[])[0].items[0]),
      );
    const inRequest = (change: (value: Json) => void) =>
      edit((value) => change(value.request as Json));
    const set = (key: string, value: unknown) => (target: Json) => {
      target[key] = value;
    };

    it.each<[string, string, (text: string) => string]>([
      ["JSON이 아님", DRAFT, () => "{"],
      ["옛 판", DRAFT, edit(set("version", 0))],
      ["주인을 모름", DRAFT, edit(set("owner", undefined))],
      ["모르는 상태", DRAFT, edit(set("phase", { status: "new" }))],
      ["안이 없음", DRAFT, inData(set("variants", []))],
      ["지역이 다름", DRAFT, inData(set("region", "SEOUL"))],
      ["없는 날짜", DRAFT, inData(set("travelDate", "2026-02-31"))],
      ["박 수가 음수", DRAFT, inData(set("duration", -1))],
      ["제안이 없음", DRAFT, inData(set("suggestions", undefined))],
      ["날이 없음", DRAFT, inVariant(set("days", undefined))],
      ["장소가 없음", DRAFT, inVariant(set("days", [{ dayId: "x" }]))],
      ["합계가 없음", DRAFT, inVariant(set("metrics", undefined))],
      ["모르는 이동 수단", DRAFT, inVariant(set("travelMode", "BIKE"))],
      ["장소 id가 없음", DRAFT, inItem(set("contentId", undefined))],
      ["시각이 숫자", DRAFT, inItem(set("startTime", 600))],
      ["요청이 없음", DRAFT, edit(set("request", null))],
      ["요청에 담은 곳이 없음", DRAFT, inRequest(set("items", undefined))],
      ["요청에 옵션이 없음", DRAFT, inRequest(set("options", undefined))],
      ["모르는 동행", DRAFT, inRequest(set("companions", ["ALONE"]))],
      ["없는 안을 고침", DRAFT, edit(set("edited", { 2: carDays }))],
      ["안 번호가 아님", DRAFT, edit(set("edited", { a: carDays }))],
      ["고친 날이 깨짐", DRAFT, edit(set("edited", { 0: [{}] }))],
      ["닫은 제안이 깨짐", DRAFT, edit(set("closedSuggestions", [1]))],
      [
        "오류에 문구가 없음",
        DRAFT,
        edit((value) => set("error", { code: "A" })(value.phase as Json)),
      ],
    ])("만든 일정: %s", async (_, key, spoil) => {
      claim("uid-1");
      preview();
      sessionStorage.setItem(key, spoil(sessionStorage.getItem(key) ?? ""));

      await reloadAs("uid-1");

      expect(draft()).toMatchObject({
        phase: { status: "idle" },
        request: null,
        variantIndex: 0,
        edited: {},
      });
      expect(sessionStorage).toHaveLength(0);
    });

    it.each<[string, (text: string) => string, number, number]>([
      ["없는 안", edit(set("variantIndex", 9)), 1, 1],
      ["없는 날", edit(set("selectedDay", 9)), 1, 1],
      ["음수", edit(set("selectedDay", -1)), 1, 0],
      ["숫자가 아님", edit(set("variantIndex", "1")), 0, 1],
      ["다른 주인", edit(set("owner", "uid-2")), 0, 0],
      ["JSON이 아님", () => "{", 0, 0],
    ])(
      "고른 안과 보던 날만 어긋나면 일정은 두고 범위 안으로 맞춘다: %s",
      async (_, spoil, variantIndex, selectedDay) => {
        claim("uid-1");
        preview();
        draft().chooseVariant(1);
        draft().selectDay(1);
        sessionStorage.setItem(VIEW, spoil(sessionStorage.getItem(VIEW) ?? ""));

        await reloadAs("uid-1");

        expect(draft()).toMatchObject({
          phase: { status: "preview" },
          variantIndex,
          selectedDay,
        });
      },
    );

    it.each<[string, string, unknown]>([
      ["고치던 일정의 날이 깨짐", EDITS, { edits: { "trip-1": [{}] } }],
      ["고치던 일정이 목록", EDITS, { edits: [] }],
      ["출발 시각이 아님", DAY_START, { tripKey: "k", times: ["25:00"] }],
      ["출발 시각이 범위 밖", DAY_START, { tripKey: "k", times: ["20:00"] }],
      ["어느 여행인지 모름", DAY_START, { times: ["10:00"] }],
    ])("%s", async (_, key, value) => {
      sessionStorage.setItem(
        key,
        JSON.stringify({ version: 1, owner: "uid-1", ...(value as object) }),
      );

      await reloadAs("uid-1");

      expect(trips.getState().edits).toEqual({});
      expect(starts.getState().times).toEqual([]);
      expect(sessionStorage).toHaveLength(0);
    });
  });
});
