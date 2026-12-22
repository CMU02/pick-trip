import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PlaceFacts } from "./PlaceFacts";

const SENTENCE =
  "하동 가탄마을은 언제든 열려 있고 쉬는 날이 없어요. 대신 주차는 안 돼요. 두 시간쯤 머물면 알맞고, 예약이 필요한지는 아직 몰라요.";

// 화면 높이 1000, 문단 높이 150이면 top 820에서 시작해 420에서 끝난다.
const VIEWPORT = 1000;
const HEIGHT = 150;
const TOP_BEFORE = 820;
const TOP_HALF = 620;
const TOP_DONE = 420;

let top = TOP_BEFORE;
let frames: Map<number, FrameRequestCallback>;
let nextFrameId = 0;

function flushFrames() {
  const pending = [...frames.values()];
  frames.clear();
  for (const callback of pending) callback(0);
}

function scrollTo(nextTop: number, type: "scroll" | "resize" = "scroll") {
  top = nextTop;
  window.dispatchEvent(new Event(type));
  flushFrames();
}

const words = (container: HTMLElement) =>
  Array.from(container.querySelectorAll("[data-word]"));

const darkCount = (container: HTMLElement) =>
  words(container).filter((word) => !word.hasAttribute("data-off")).length;

function reduceMotion() {
  const original = window.matchMedia;
  vi.spyOn(window, "matchMedia").mockImplementation((query) => ({
    ...original(query),
    matches: query === "(prefers-reduced-motion: reduce)",
  }));
}

beforeEach(() => {
  top = TOP_BEFORE;
  frames = new Map();
  vi.stubGlobal("innerHeight", VIEWPORT);
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    nextFrameId += 1;
    frames.set(nextFrameId, callback);
    return nextFrameId;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => {
    frames.delete(id);
  });
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
    () => new DOMRect(0, top, 1100, HEIGHT),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("PlaceFacts", () => {
  it("흐린 단어까지 포함한 문장 전체를 스크린리더가 읽을 수 있다", () => {
    const { container } = render(<PlaceFacts />);

    expect(
      screen.getByRole("region", { name: "장소 정보 미리 보기" }),
    ).toBeInTheDocument();
    expect(container.querySelector("p")?.textContent?.trim()).toBe(SENTENCE);
    for (const word of words(container)) {
      expect(word.closest("[aria-hidden='true']")).toBeNull();
    }
  });

  it("스크롤을 내리면 앞 단어부터 진해진다", () => {
    const { container } = render(<PlaceFacts />);
    expect(darkCount(container)).toBe(0);

    scrollTo(TOP_HALF);

    const all = words(container);
    const half = all.length / 2;
    for (const word of all.slice(0, half)) {
      expect(word).not.toHaveAttribute("data-off");
    }
    for (const word of all.slice(half)) {
      expect(word).toHaveAttribute("data-off");
    }

    scrollTo(TOP_DONE);
    expect(darkCount(container)).toBe(all.length);
  });

  it("위로 되돌리면 다시 흐려진다", () => {
    const { container } = render(<PlaceFacts />);
    scrollTo(TOP_DONE);

    scrollTo(TOP_BEFORE);

    expect(darkCount(container)).toBe(0);
  });

  it("창 크기가 바뀌어도 진하기를 다시 계산한다", () => {
    const { container } = render(<PlaceFacts />);

    scrollTo(TOP_DONE, "resize");

    expect(darkCount(container)).toBe(words(container).length);
  });

  it("한 프레임 안의 연속 스크롤은 한 번만 계산한다", () => {
    render(<PlaceFacts />);

    window.dispatchEvent(new Event("scroll"));
    window.dispatchEvent(new Event("scroll"));

    expect(frames.size).toBe(1);
  });

  it("동작 줄이기면 처음부터 모든 단어가 진하다", () => {
    reduceMotion();

    const { container } = render(<PlaceFacts />);

    expect(darkCount(container)).toBe(words(container).length);
    scrollTo(TOP_BEFORE);
    expect(darkCount(container)).toBe(words(container).length);
  });

  it("사라지면 대기 중인 프레임을 취소하고 scroll·resize에 반응하지 않는다", () => {
    const { unmount } = render(<PlaceFacts />);
    window.dispatchEvent(new Event("scroll"));
    expect(frames.size).toBe(1);

    unmount();
    expect(frames.size).toBe(0);

    window.dispatchEvent(new Event("scroll"));
    window.dispatchEvent(new Event("resize"));
    expect(frames.size).toBe(0);
  });
});
