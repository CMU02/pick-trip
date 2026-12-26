import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useMapStageStore } from "@/stores/mapStageStore";

import { FoldedBar } from "./FoldedBar";

const setup = (over: Partial<Parameters<typeof FoldedBar>[0]> = {}) => {
  const onOpen = vi.fn();
  render(
    <FoldedBar
      mood="happy"
      placeCount={4}
      pinnedCount={4}
      isThinking={false}
      onOpen={onOpen}
      {...over}
    />,
  );
  return { onOpen, bar: screen.getByRole("button", { name: /이어 보기/ }) };
};

describe("FoldedBar", () => {
  beforeEach(() => {
    useMapStageStore.setState(useMapStageStore.getInitialState(), true);
  });

  it("지도에 표시한 추천의 수를 말하고, 누르면 대화를 편다", async () => {
    const { bar, onOpen } = setup();
    expect(bar).toHaveTextContent("추천한 4곳을 지도에 표시했어요");
    expect(bar).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(bar);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("추천이 없으면 나눈 대화가 있다고만 말한다", () => {
    const { bar } = setup({ placeCount: 0, pinnedCount: 0 });
    expect(bar).toHaveTextContent("담이와 나눈 대화가 있어요");
  });

  it("지도에 표시하지 못했으면 표시했다고 말하지 않는다", () => {
    const { bar } = setup({ pinnedCount: 0 });
    expect(bar).toHaveTextContent("담이가 4곳을 추천했어요");
  });

  it("답을 기다리는 중임을 알린다", () => {
    const { bar } = setup({ isThinking: true });
    expect(bar).toHaveTextContent("갈 만한 곳을 살펴보고 있어요");
  });

  it("가로로 든 휴대폰에서만 핀을 고른 동안 감춘다", () => {
    const { bar } = setup();
    act(() => useMapStageStore.getState().select("a"));
    expect(bar).toBeVisible();

    cleanup();
    useMapStageStore.getState().select(null);
    const original = window.matchMedia;
    vi.spyOn(window, "matchMedia").mockImplementation((query) => ({
      ...original(query),
      matches: query === "(min-width: 768px) and (max-height: 560px)",
    }));
    const low = setup().bar;
    act(() => useMapStageStore.getState().select("a"));
    expect(low).not.toBeVisible();
    act(() => useMapStageStore.getState().select(null));
    expect(low).toBeVisible();
  });
});
