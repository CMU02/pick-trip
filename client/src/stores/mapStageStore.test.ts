import { beforeEach, describe, expect, it } from "vitest";

import type { MapScene } from "@/types/mapScene";

import { useMapStageStore } from "./mapStageStore";

const scene = (owner: MapScene["owner"]): MapScene => ({
  owner,
  pins: [],
  fit: null,
});
const stage = () => useMapStageStore.getState();

beforeEach(() => {
  useMapStageStore.setState(useMapStageStore.getInitialState(), true);
});

describe("장면의 주인", () => {
  it("앞 화면이 늦게 정리해도 새 화면의 장면을 지우지 않는다", () => {
    stage().setScene(scene("chat"));
    const history = scene("history");
    stage().setScene(history);
    stage().select("a");

    stage().clearScene("chat");

    expect(stage()).toMatchObject({ scene: history, selectedId: "a" });
  });

  it("주인이 지우면 고른 핀과 함께 사라진다", () => {
    stage().setScene(scene("chat"));
    stage().select("a");
    stage().hover("b");

    stage().clearScene("chat");

    expect(stage()).toMatchObject({
      scene: null,
      selectedId: null,
      hotId: null,
    });
  });

  it("주인이 바뀌면 고른 핀과 강조를 비우고, 그대로면 지킨다", () => {
    stage().setScene(scene("chat"));
    stage().select("a");
    stage().hover("b");

    stage().setScene(scene("chat"));
    expect(stage()).toMatchObject({ selectedId: "a", hotId: "b" });

    stage().setScene(scene("history"));
    expect(stage()).toMatchObject({ selectedId: null, hotId: null });
  });
});
