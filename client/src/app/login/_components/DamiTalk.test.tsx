import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DamiTalk } from "./DamiTalk";

const GREETING = "어서 와요. AI 길잡이 담이예요.";
const FOLLOW_UP = "일정을 만들거나 이어서 볼까요?";
const HADONG = {
  question: "하동엔 뭐가 있어?",
  answer: "녹차밭이랑 섬진강이요. 십리벚꽃길도 있어요.",
};
const YEONGJU = {
  question: "영주랑 예천은?",
  answer: "영주엔 부석사, 예천엔 회룡포가 있어요.",
};

const advance = (ms: number) => act(() => vi.advanceTimersByTime(ms));

const ask = (question: string) =>
  fireEvent.click(screen.getByRole("button", { name: question }));

// 말풍선에 눈으로 보이는 글자(자리 잡기용 문장과 스크린리더용 문장은 제외).
const bubbleText = (container: HTMLElement) =>
  container.querySelector('p[aria-hidden="true"] > span:last-child')
    ?.textContent;

const spokenText = (container: HTMLElement) =>
  container.querySelector("[aria-live]")?.textContent;

const mood = (container: HTMLElement) =>
  container.querySelector("[data-dami]")?.getAttribute("data-mood");

const reduceMotion = () =>
  vi.spyOn(window, "matchMedia").mockImplementation((query) => ({
    matches: query === "(prefers-reduced-motion: reduce)",
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }));

describe("DamiTalk", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("첫 인사가 한 글자씩 나온 뒤 잠시 후 다음 말로 넘어간다", () => {
    const { container } = render(<DamiTalk />);

    expect(bubbleText(container)).toBe("");
    advance(62);
    expect(bubbleText(container)).toBe(GREETING.slice(0, 1));
    advance(62);
    expect(bubbleText(container)).toBe(GREETING.slice(0, 2));
    advance(62 * GREETING.length);
    expect(bubbleText(container)).toBe(GREETING);
    expect(mood(container)).toBe("happy");

    advance(3400);
    expect(spokenText(container)).toBe(FOLLOW_UP);
    expect(bubbleText(container)).toBe(FOLLOW_UP);
    expect(mood(container)).toBe("neutral");
  });

  it("질문을 누르면 생각하는 표정 뒤에 해당 답이 나온다", () => {
    const { container } = render(<DamiTalk />);

    ask(HADONG.question);
    expect(mood(container)).toBe("thinking");
    expect(bubbleText(container)).toBe("음…");

    advance(550);
    expect(mood(container)).not.toBe("thinking");
    advance(62 * HADONG.answer.length);
    expect(bubbleText(container)).toBe(HADONG.answer);
    expect(mood(container)).toBe("cheer");

    // 질문한 뒤에는 첫 인사의 다음 말이 답을 덮어쓰지 않는다.
    advance(10_000);
    expect(bubbleText(container)).toBe(HADONG.answer);
  });

  it.each([
    ["생각하는 중", 200],
    ["답을 말하는 중", 550 + 62 * 5],
  ])("%s에 다른 질문을 누르면 마지막 질문의 답만 나온다", (_, elapsed) => {
    const { container } = render(<DamiTalk />);

    ask(HADONG.question);
    advance(elapsed);
    ask(YEONGJU.question);
    advance(550 + 62 * HADONG.answer.length);

    expect(bubbleText(container)).toBe(YEONGJU.answer);
    expect(spokenText(container)).toBe(YEONGJU.answer);
    advance(10_000);
    expect(bubbleText(container)).toBe(YEONGJU.answer);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("동작 줄이기를 켜면 글자를 나눠 쓰거나 생각하지 않고 바로 전체 문장을 보여준다", () => {
    reduceMotion();
    const { container } = render(<DamiTalk />);

    expect(bubbleText(container)).toBe(GREETING);
    // 누르지 않았는데 말풍선이 저절로 바뀌지 않는다.
    advance(10_000);
    expect(bubbleText(container)).toBe(GREETING);

    ask(HADONG.question);
    expect(bubbleText(container)).toBe(HADONG.answer);
    expect(mood(container)).toBe("cheer");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("스크린리더에는 글자를 쓰는 중에도 전체 문장을 전달한다", () => {
    const { container } = render(<DamiTalk />);

    expect(spokenText(container)).toBe(GREETING);
    advance(62);
    expect(spokenText(container)).toBe(GREETING);

    ask(HADONG.question);
    // 생각하는 동안에는 직전 문장이 그대로 남는다.
    expect(spokenText(container)).toBe(GREETING);
    advance(550);
    expect(spokenText(container)).toBe(HADONG.answer);
    advance(62);
    expect(spokenText(container)).toBe(HADONG.answer);
  });

  it.each([
    ["첫 인사 중", false],
    ["질문에 답하기 전", true],
  ])("%s에 화면을 벗어나면 타이머가 남지 않는다", (_, asked) => {
    const { unmount } = render(<DamiTalk />);
    if (asked) ask(HADONG.question);
    expect(vi.getTimerCount()).toBeGreaterThan(0);

    unmount();

    expect(vi.getTimerCount()).toBe(0);
  });
});
