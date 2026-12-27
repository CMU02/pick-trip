import { beforeEach, describe, expect, it } from "vitest";

import { moveItem, removeItem } from "@/lib/itineraryEdit";
import type {
  Day,
  ItineraryGenerateResponse,
  ItineraryResponse,
  ItinerarySuggestion,
} from "@/types/itinerary";

import {
  type DraftRequest,
  draftDays,
  useItineraryDraftStore,
} from "./itineraryDraftStore";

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
  metrics: {
    totalTravelMinutes: null,
    totalWalkingMinutes: null,
    totalTransitCost: null,
    placeCount: null,
    unavailableReasons: {},
  },
});

const carDays = [day(1, ["a", "b", "c"])];
const transitDays = [day(1, ["c", "b", "a"])];
const generated: ItineraryGenerateResponse = {
  title: "하동 여행",
  region: "HADONG",
  travelDate: "2026-08-01",
  duration: 0,
  days: carDays,
  adjustments: [],
  variants: [variant("CAR", carDays), variant("TRANSIT", transitDays)],
  suggestions: [suggestion],
};
const saved: ItineraryResponse = {
  itineraryId: "itinerary-1",
  title: "하동 여행",
  region: "HADONG",
  travelDate: "2026-08-01",
  duration: 0,
  lastModifiedAt: "2026-08-01T00:00:00Z",
  days: [day(1, ["a", "b"])],
};
const request: DraftRequest = {
  region: "HADONG",
  startDate: "2026-08-01",
  nights: 0,
  companions: [],
  options: {},
  items: [],
};

const state = () => useItineraryDraftStore.getState();
const places = () =>
  draftDays(state()).map((d) => d.items.map((item) => item.contentId));
const moveUp = (id: string) => (days: Day[]) =>
  moveItem(days, "day-1", `item-${id}`, "up");

function startPreview() {
  const turn = state().start(request);
  state().finish(turn, { status: "preview", data: generated });
  return turn;
}

function startSaved() {
  const turn = startPreview();
  state().beginSave();
  state().finish(turn, { status: "saved", data: saved });
  return turn;
}

describe("itineraryDraftStore", () => {
  beforeEach(() => {
    useItineraryDraftStore.setState(
      useItineraryDraftStore.getInitialState(),
      true,
    );
  });

  describe("차례", () => {
    it("새로 시작하면 앞서 고른 안과 고친 것, 닫은 제안을 모두 비운다", () => {
      const first = startPreview();
      state().acceptSuggestion(suggestion);
      state().chooseVariant(1);
      state().selectDay(1);

      const second = state().start(request);

      expect(second).not.toBe(first);
      expect(state()).toMatchObject({
        phase: { status: "loading" },
        request,
        variantIndex: 0,
        edited: {},
        savedEdit: null,
        closedSuggestions: [],
        selectedDay: 0,
      });
    });

    it("그사이 새로 시작했으면 앞서 보낸 요청의 결과를 버린다", () => {
      const first = state().start(request);
      state().start(request);

      expect(
        state().finish(first, { status: "preview", data: generated }),
      ).toBe(false);
      expect(state().phase.status).toBe("loading");
    });

    it("비운 뒤에 온 결과를 버린다", () => {
      const turn = state().start(request);
      state().reset();

      expect(state().finish(turn, { status: "preview", data: generated })).toBe(
        false,
      );
      expect(state()).toMatchObject({
        phase: { status: "idle" },
        request: null,
      });
    });
  });

  describe("고치기", () => {
    it("안을 바꿔 봐도 안마다 고친 것이 남는다", () => {
      startPreview();
      state().edit(moveUp("b"));
      state().chooseVariant(1);
      expect(places()).toEqual([["c", "b", "a"]]);
      state().edit(moveUp("a"));

      expect(places()).toEqual([["c", "a", "b"]]);
      state().chooseVariant(0);
      expect(places()).toEqual([["b", "a", "c"]]);
    });

    it("없는 안은 고르지 않는다", () => {
      startPreview();
      state().chooseVariant(2);

      expect(state().variantIndex).toBe(0);
    });

    it("서버가 빼고 준 빈 날에도 장소를 넣을 수 있게 모든 날을 넘긴다", () => {
      const turn = state().start(request);
      state().finish(turn, {
        status: "preview",
        data: { ...generated, duration: 1 },
      });

      state().edit((days) =>
        days.map((d) => (d.dayIndex === 2 ? day(2, ["x"]) : d)),
      );

      expect(places()).toEqual([["a", "b", "c"], ["x"]]);
    });

    it("그대로 두면 늘 같은 배열을 준다", () => {
      expect(draftDays(state())).toBe(draftDays(state()));
      startPreview();
      expect(draftDays(state())).toBe(carDays);
    });

    it("만드는 중에는 고치지 않는다", () => {
      state().start(request);
      state().edit(() => [day(1, ["x"])]);

      expect(state().edited).toEqual({});
    });
  });

  describe("제안", () => {
    it("순서를 고친 뒤 받아들이면 둘 다 남는다", () => {
      startPreview();
      state().edit(moveUp("c"));
      expect(places()).toEqual([["a", "c", "b"]]);

      state().acceptSuggestion(suggestion);

      expect(places()).toEqual([["b", "c", "a"]]);
      expect(state().closedSuggestions).toHaveLength(1);
    });

    it("두 번 눌러도 한 번만 바꾼다", () => {
      startPreview();
      state().acceptSuggestion(suggestion);
      state().acceptSuggestion(suggestion);

      expect(places()).toEqual([["b", "a", "c"]]);
    });

    it("괜찮다고 하면 순서는 그대로 두고 닫는다", () => {
      startPreview();
      state().rejectSuggestion(suggestion);

      expect(places()).toEqual([["a", "b", "c"]]);
      expect(state().closedSuggestions).toHaveLength(1);
    });

    it("이미 뺀 곳의 제안과, 첫 안이 아닌 안에서는 바꾸지 않는다", () => {
      startPreview();
      state().chooseVariant(1);
      state().acceptSuggestion(suggestion);
      expect(places()).toEqual([["c", "b", "a"]]);

      state().chooseVariant(0);
      state().edit((days) => removeItem(days, "day-1", "item-b"));
      state().acceptSuggestion(suggestion);
      expect(places()).toEqual([["a", "c"]]);
      expect(state().closedSuggestions).toEqual([]);
    });
  });

  describe("처음 저장", () => {
    it("저장하기 전 화면에서만 시작하고, 두 번 눌러도 한 번만 시작한다", () => {
      expect(state().beginSave()).toBeNull();
      const turn = startPreview();

      expect(state().beginSave()).toEqual({ turn, data: generated });
      expect(state().phase.status).toBe("saving");
      expect(state().beginSave()).toBeNull();
    });

    it("비로그인 예시는 저장하지 않는다", () => {
      const turn = state().start(request);
      state().finish(turn, { status: "loginPreview", data: generated });

      expect(state().beginSave()).toBeNull();
    });

    it("저장하는 동안에는 고치거나 안을 바꾸지 못하고, 실패하면 고친 것을 둔 채 풀린다", () => {
      const turn = startPreview();
      state().edit(moveUp("b"));
      state().beginSave();
      state().edit(moveUp("c"));
      state().acceptSuggestion(suggestion);
      state().chooseVariant(1);
      expect(state().variantIndex).toBe(0);
      expect(places()).toEqual([["b", "a", "c"]]);

      state().finish(turn, {
        status: "preview",
        data: generated,
        error: { message: "실패" },
      });

      expect(places()).toEqual([["b", "a", "c"]]);
      state().edit(moveUp("c"));
      expect(places()).toEqual([["b", "c", "a"]]);
      expect(state().beginSave()).not.toBeNull();
    });
  });

  describe("고친 것 저장", () => {
    it("저장한 뒤 고친 것은 따로 두고, 다시 저장하면 서버가 준 일정으로 맞춘다", () => {
      const turn = startSaved();
      expect(places()).toEqual([["a", "b"]]);
      state().edit(moveUp("b"));
      expect(places()).toEqual([["b", "a"]]);
      expect(state().phase).toEqual({ status: "saved", data: saved });

      expect(state().beginSaveChanges()).toBe(turn);
      const next = { ...saved, days: [day(1, ["b", "a"])] };
      expect(state().replaceSaved(turn, next)).toBe(true);

      expect(state()).toMatchObject({
        phase: { status: "saved", data: next },
        savedEdit: null,
        isSavingChanges: false,
      });
    });

    it("고친 것이 없으면 시작하지 않는다", () => {
      startSaved();

      expect(state().beginSaveChanges()).toBeNull();
      expect(state().isSavingChanges).toBe(false);
    });

    it("저장하는 동안에는 또 시작하거나 고치지 못하고, 실패하면 고친 것을 둔 채 풀린다", () => {
      const turn = startSaved();
      state().edit(moveUp("b"));
      state().beginSaveChanges();

      expect(state().beginSaveChanges()).toBeNull();
      state().edit(() => []);
      expect(places()).toEqual([["b", "a"]]);

      state().failSaveChanges(turn);
      expect(state().isSavingChanges).toBe(false);
      expect(places()).toEqual([["b", "a"]]);
      expect(state().beginSaveChanges()).toBe(turn);
    });

    it.each([
      ["새로 시작하면", () => void state().start(request), "loading"],
      ["비우면", () => state().reset(), "idle"],
    ])("%s 잠금이 풀리고, 늦게 온 응답은 버린다", (_, leave, status) => {
      const turn = startSaved();
      state().edit(moveUp("b"));
      state().beginSaveChanges();

      leave();

      expect(state().isSavingChanges).toBe(false);
      expect(state().replaceSaved(turn, saved)).toBe(false);
      expect(state().phase.status).toBe(status);
    });

    it("앞 차례의 실패가 다음 일정의 잠금을 풀지 않는다", () => {
      const first = startSaved();
      state().edit(moveUp("b"));
      state().beginSaveChanges();
      startSaved();
      state().edit(moveUp("b"));
      state().beginSaveChanges();

      state().failSaveChanges(first);

      expect(state().isSavingChanges).toBe(true);
    });
  });
});
