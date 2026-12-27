import { beforeEach, describe, expect, it, vi } from "vitest";

const getRecommendations = vi.fn();
vi.mock("@/services/recommendationService", () => ({
  getRecommendations: (input: unknown) => getRecommendations(input),
}));

import { EMPTY_TRIP } from "@/lib/dami/snapshot";
import { useBasketStore } from "@/stores/basketStore";
import type { BasketItem } from "@/types/basket";
import type { Content } from "@/types/content";
import type { DamiTrip } from "@/types/dami";

import {
  rememberRemoved,
  swapForSimilar,
  useSimilarSearch,
} from "./similarPlace";

const content = (id: string, over: Partial<Content> = {}): Content => ({
  id,
  name: `장소 ${id}`,
  region: "HADONG",
  category: "CULTURE",
  imageUrl: null,
  address: "",
  ...over,
});
const item = (id: string, over: Partial<BasketItem> = {}): BasketItem => ({
  content: content(id),
  addedAt: 1,
  priority: "MUST",
  desiredStayMinutes: 90,
  ...over,
});
const TRIP: DamiTrip = {
  ...EMPTY_TRIP,
  region: "HADONG",
  tripDate: { startDate: "2027-01-09", nights: 1 },
  companion: "WITH_KIDS",
  styles: ["FOOD_FOCUSED"],
};
const { save, clear } = useBasketStore.getState();
const ids = () => useBasketStore.getState().items.map((i) => i.content.id);

describe("swapForSimilar", () => {
  beforeEach(() => {
    localStorage.clear();
    useBasketStore.setState({ hydrated: true });
    clear();
    save([item("1"), item("2", { isStart: true })]);
    getRecommendations.mockReset();
  });

  it("같은 지역과 분류, 정한 조건으로 한 곳을 묻고 그 자리에 바꿔 담는다", async () => {
    getRecommendations.mockResolvedValue([content("9")]);

    const result = await swapForSimilar(content("2"), TRIP);

    expect(getRecommendations).toHaveBeenCalledExactlyOnceWith({
      region: "HADONG",
      nights: 1,
      travelDate: "2027-01-09",
      conditions: ["WITH_KIDS", "FOOD_FOCUSED"],
      category: "CULTURE",
      size: 1,
      excludeContentIds: ["1", "2"],
    });
    expect(result).toMatchObject({
      status: "replaced",
      old: { content: { id: "2" }, isStart: true, desiredStayMinutes: 90 },
      next: { id: "9" },
    });
    expect(ids()).toEqual(["1", "9"]);
    const swapped = useBasketStore.getState().items[1];
    expect(swapped).toMatchObject({
      priority: "MUST",
      desiredStayMinutes: null,
    });
    expect(swapped.isStart).toBeUndefined();
  });

  it("바꾼 곳과 이번에 뺀 곳은 다시 추천받지 않는다", async () => {
    rememberRemoved(content("7"));
    getRecommendations.mockResolvedValueOnce([content("9")]);
    await swapForSimilar(content("2"), TRIP);
    getRecommendations.mockResolvedValueOnce([content("10")]);
    await swapForSimilar(content("9"), TRIP);

    expect(getRecommendations.mock.lastCall?.[0].excludeContentIds).toEqual([
      "1",
      "9",
      "2",
      "7",
    ]);
  });

  it.each([
    ["바구니가 비면", () => clear()],
    [
      "다른 지역의 곳을 빼면",
      () => rememberRemoved(content("y", { region: "YEONGJU" })),
    ],
    [
      "비는 때 없이 다른 지역으로 바뀌면",
      () =>
        save([{ ...item("y"), content: content("y", { region: "YEONGJU" }) }]),
    ],
  ])("%s 뺀 곳의 기록을 지운다", async (_, change) => {
    rememberRemoved(content("7"));
    change();
    save([item("1")]);
    getRecommendations.mockResolvedValue([]);

    await swapForSimilar(content("1"), TRIP);

    expect(getRecommendations.mock.lastCall?.[0].excludeContentIds).toEqual([
      "1",
    ]);
  });

  it("추천이 없거나 다른 지역이면 바꾸지 않는다", async () => {
    getRecommendations.mockResolvedValueOnce([]);
    expect(await swapForSimilar(content("2"), TRIP)).toEqual({
      status: "none",
    });
    getRecommendations.mockResolvedValueOnce([
      content("9", { region: "YEONGJU" }),
    ]);
    expect(await swapForSimilar(content("2"), TRIP)).toEqual({
      status: "none",
    });
    expect(ids()).toEqual(["1", "2"]);
  });

  it("찾는 동안 또 눌러도 한 번만 묻는다", async () => {
    let answer: (found: Content[]) => void = () => {};
    getRecommendations.mockReturnValueOnce(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    const first = swapForSimilar(content("2"), TRIP);

    expect(await swapForSimilar(content("1"), TRIP)).toEqual({
      status: "dropped",
    });
    expect(useSimilarSearch.getState().placeId).toBe("2");
    answer([content("9")]);
    await first;

    expect(getRecommendations).toHaveBeenCalledOnce();
    expect(ids()).toEqual(["1", "9"]);
    expect(useSimilarSearch.getState().placeId).toBeNull();
  });

  it("실패하면 바구니를 그대로 둔다", async () => {
    getRecommendations.mockRejectedValue(new Error("실패"));

    expect(await swapForSimilar(content("2"), TRIP)).toEqual({
      status: "error",
    });
    expect(ids()).toEqual(["1", "2"]);
  });

  it.each([
    ["바구니를 비웠으면", () => clear(), [], "dropped"],
    ["그 장소를 뺐으면", () => save([item("1")]), ["1"], "dropped"],
    [
      "새 장소를 먼저 담았으면",
      () => save([item("1"), item("2"), item("9")]),
      ["1", "2", "9"],
      // 원래 장소가 그대로라 바꾸지 못한 까닭을 알려야 한다.
      "none",
    ],
  ])("찾는 사이 %s 결과를 버린다", async (_, change, expected, status) => {
    let finish: (contents: Content[]) => void = () => {};
    getRecommendations.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const swapping = swapForSimilar(content("2"), TRIP);
    expect(useSimilarSearch.getState().placeId).toBe("2");
    change();
    finish([content("9")]);

    expect(await swapping).toEqual({ status });
    expect(useSimilarSearch.getState().placeId).toBeNull();
    expect(ids()).toEqual(expected);
  });
});
