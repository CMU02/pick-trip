import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { STORY_QUESTION, STORY_STOPS } from "../_lib/dayStory";
import { DayStory } from "./DayStory";

describe("DayStory", () => {
  it("세 곳의 시각과 이름이 순서대로 목록에 읽힌다", () => {
    render(<DayStory />);

    const items = within(screen.getByRole("list")).getAllByRole("listitem");

    expect(items.map((item) => item.textContent)).toEqual([
      "09:00가탄마을",
      "10:50악양면 [슬로시티]",
      "13:00고하버거 하동본점, 점심",
    ]);
  });

  it("지도 데이터 출처인 OpenStreetMap 링크가 있다", () => {
    render(<DayStory />);

    expect(
      screen.getByRole("link", { name: "© OpenStreetMap contributors" }),
    ).toHaveAttribute("href", "https://www.openstreetmap.org/copyright");
  });

  it("하동 둘러보기 링크가 있다", () => {
    render(<DayStory />);

    expect(
      screen.getByRole("link", { name: "하동에서 골라 보기" }),
    ).toHaveAttribute("href", "/explore?region=HADONG");
  });
});

// 가짜 길: 전체 100 중 40 지점이 두 번째 장소, 끝이 세 번째 장소다.
const ROUTE_LENGTH = 100;
const FIRST_LEG_LENGTH = 40;
const SECTION_HEIGHT = 4800;
const VIEWPORT_HEIGHT = 800;

function pointOnRoute(length: number) {
  const [a, b, c] = STORY_STOPS;
  const isFirst = length <= FIRST_LEG_LENGTH;
  const [from, to] = isFirst ? [a, b] : [b, c];
  const t = isFirst
    ? length / FIRST_LEG_LENGTH
    : (length - FIRST_LEG_LENGTH) / (ROUTE_LENGTH - FIRST_LEG_LENGTH);
  return {
    x: from.x + (to.x - from.x) * t,
    y: from.y + (to.y - from.y) * t,
  };
}

describe("DayStory 스크롤 동작", () => {
  const originalSize = {
    width: window.innerWidth,
    height: window.innerHeight,
  };
  const frames = new Map<number, FrameRequestCallback>();
  let nextFrameId = 0;
  let sectionTop = 0;
  let stageSize = { width: 1280, height: VIEWPORT_HEIGHT };
  let panelSize = { right: 400, height: 600 };

  function setViewport(width: number, height: number) {
    Object.defineProperty(window, "innerWidth", {
      configurable: true,
      writable: true,
      value: width,
    });
    Object.defineProperty(window, "innerHeight", {
      configurable: true,
      writable: true,
      value: height,
    });
  }

  function flushFrames() {
    const queued = [...frames.values()];
    frames.clear();
    for (const callback of queued) callback(0);
  }

  function scrollToProgress(progress: number) {
    sectionTop = -progress * (SECTION_HEIGHT - VIEWPORT_HEIGHT);
    window.dispatchEvent(new Event("scroll"));
    flushFrames();
  }

  function mockReducedMotion(initial: boolean) {
    let onChange = () => {};
    const query = {
      matches: initial,
      media: "(prefers-reduced-motion: reduce)",
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: (_: string, listener: () => void) => {
        onChange = listener;
      },
      removeEventListener: () => {},
      dispatchEvent: () => false,
    };
    vi.spyOn(window, "matchMedia").mockReturnValue(
      query as unknown as MediaQueryList,
    );
    return (matches: boolean) => {
      query.matches = matches;
      onChange();
      flushFrames();
    };
  }

  function renderStory() {
    const view = render(<DayStory />);
    const all = (name: string) =>
      Array.from(
        view.container.querySelectorAll<HTMLElement>(`[data-part="${name}"]`),
      );
    const part = (name: string) => all(name)[0];
    return { ...view, all, part };
  }

  type Story = ReturnType<typeof renderStory>;

  const flags = (story: Story, name: string, attribute: string) =>
    story.all(name).map((element) => element.hasAttribute(attribute));

  function expectScene(
    story: Story,
    scene: {
      clock: string;
      caption: string;
      stops: boolean[];
      shots: boolean[];
    },
  ) {
    expect(story.part("clock")).toHaveTextContent(scene.clock);
    expect(story.part("now").textContent).toBe(scene.caption);
    expect(flags(story, "stop", "data-on")).toEqual(scene.stops);
    expect(flags(story, "shot", "data-on")).toEqual(scene.shots);
  }

  const FIRST_SCENE = {
    clock: "09:00",
    caption: "가탄마을",
    stops: [true, false, false],
    shots: [true, false, false],
  };
  const LAST_SCENE = {
    clock: "14:00",
    caption: "세 곳을 모두 돌았어요",
    stops: [true, true, true],
    shots: [true, true, true],
  };

  function expectRiderAt(story: Story, stopIndex: number) {
    const { x, y } = STORY_STOPS[stopIndex];
    expect(story.part("rider").style.transform).toContain(
      `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`,
    );
  }

  beforeEach(() => {
    frames.clear();
    sectionTop = 0;
    stageSize = { width: 1280, height: VIEWPORT_HEIGHT };
    panelSize = { right: 400, height: 600 };
    setViewport(1280, VIEWPORT_HEIGHT);

    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
      nextFrameId += 1;
      frames.set(nextFrameId, callback);
      return nextFrameId;
    });
    vi.stubGlobal("cancelAnimationFrame", (id: number) => {
      frames.delete(id);
    });

    Object.defineProperty(SVGElement.prototype, "getTotalLength", {
      configurable: true,
      value(this: SVGElement) {
        return this.getAttribute("data-part") === "first-leg"
          ? FIRST_LEG_LENGTH
          : ROUTE_LENGTH;
      },
    });
    Object.defineProperty(SVGElement.prototype, "getPointAtLength", {
      configurable: true,
      value: pointOnRoute,
    });

    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
      function (this: Element) {
        if (this.tagName === "SECTION") {
          return new DOMRect(0, sectionTop, stageSize.width, SECTION_HEIGHT);
        }
        if (this.getAttribute("data-part") === "panel") {
          return new DOMRect(0, 0, panelSize.right, panelSize.height);
        }
        return new DOMRect(0, 0, stageSize.width, stageSize.height);
      },
    );
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    Reflect.deleteProperty(SVGElement.prototype, "getTotalLength");
    Reflect.deleteProperty(SVGElement.prototype, "getPointAtLength");
    setViewport(originalSize.width, originalSize.height);
  });

  it("처음에는 09:00 첫 장면이고 말풍선과 핀이 없다", () => {
    const story = renderStory();

    expectScene(story, FIRST_SCENE);
    expect(story.part("talk")).not.toHaveAttribute("data-on");
    expect(story.part("question").textContent).toBe("");
    expect(flags(story, "pin", "data-hidden")).toEqual([true, true, true]);
    for (const line of story.all("line")) {
      expect(line.style.visibility).toBe("hidden");
    }
  });

  it("조금 스크롤하면 질문이 타이핑된 뒤 답이 나온다", () => {
    const story = renderStory();

    scrollToProgress(0.03);
    const typed = story.part("question").textContent ?? "";
    expect(story.part("talk")).toHaveAttribute("data-on");
    expect(typed.length).toBeGreaterThan(0);
    expect(typed.length).toBeLessThan(STORY_QUESTION.length);
    expect(STORY_QUESTION.startsWith(typed)).toBe(true);
    expect(story.part("answer")).not.toHaveAttribute("data-on");

    scrollToProgress(0.1);
    expect(story.part("question").textContent).toBe(STORY_QUESTION);
    expect(story.part("answer")).toHaveAttribute("data-on");

    scrollToProgress(0.2);
    expect(story.part("talk")).not.toHaveAttribute("data-on");
  });

  it.each([
    {
      name: "악양면으로 이동하는 중",
      progress: 0.38,
      clock: "10:40",
      caption: "악양면으로 가는 길, 차로 20분",
      stops: [true, false, false],
      shots: [true, false, false],
    },
    {
      name: "악양면에 머무는 중",
      progress: 0.5,
      clock: "11:45",
      caption: "악양면 [슬로시티]",
      stops: [false, true, false],
      shots: [true, true, false],
    },
    {
      name: "점심 먹으러 이동하는 중",
      progress: 0.6,
      clock: "12:35",
      caption: "고하버거로 가는 길, 차로 40분",
      stops: [false, true, false],
      shots: [true, true, false],
    },
  ])("$name에는 시계·설명·목록·사진이 그 시각에 맞는다", (scene) => {
    const story = renderStory();

    scrollToProgress(scene.progress);

    expectScene(story, scene);
    expect(flags(story, "pin", "data-hidden")).toEqual([false, false, false]);
    for (const line of story.all("line")) {
      expect(line.style.visibility).toBe("visible");
    }
  });

  it("담이는 머무는 시각에 그 장소의 핀 위에 있다", () => {
    const story = renderStory();

    scrollToProgress(0.5);
    expectRiderAt(story, 1);

    scrollToProgress(0.8);
    expectRiderAt(story, 2);
    expect(story.part("rider").querySelector("[data-dami]")).toHaveAttribute(
      "data-mood",
      "cheer",
    );
  });

  it("끝까지 스크롤하면 14:00에 세 곳을 모두 돈 모습이 된다", () => {
    const story = renderStory();

    scrollToProgress(1);

    expectScene(story, LAST_SCENE);
    expectRiderAt(story, 2);
  });

  it("빠르게 지나쳐 섹션이 화면 밖으로 나가도 마지막 장면으로 끝난다", () => {
    const story = renderStory();

    scrollToProgress(3);

    expectScene(story, LAST_SCENE);
    expect(story.part("talk")).not.toHaveAttribute("data-on");
  });

  it("위로 되돌리면 첫 장면으로 돌아간다", () => {
    const story = renderStory();
    scrollToProgress(1);

    scrollToProgress(-0.5);

    expectScene(story, FIRST_SCENE);
    expectRiderAt(story, 0);
    expect(flags(story, "pin", "data-hidden")).toEqual([true, true, true]);
  });

  it("동작 줄이기면 스크롤과 무관하게 완성된 모습이다", () => {
    mockReducedMotion(true);
    const story = renderStory();
    expectScene(story, LAST_SCENE);

    scrollToProgress(0.5);
    expectScene(story, LAST_SCENE);
    scrollToProgress(0);
    expectScene(story, LAST_SCENE);
  });

  it("보는 중에 동작 줄이기를 켜고 끄면 바로 반영된다", () => {
    const setReducedMotion = mockReducedMotion(false);
    const story = renderStory();
    scrollToProgress(0.5);

    setReducedMotion(true);
    expectScene(story, LAST_SCENE);

    setReducedMotion(false);
    expect(story.part("clock")).toHaveTextContent("11:45");
  });

  it("좁은 화면에서도 말풍선이 지도 영역을 넘지 않는다", () => {
    setViewport(360, VIEWPORT_HEIGHT);
    stageSize = { width: 360, height: VIEWPORT_HEIGHT };
    panelSize = { right: 360, height: 320 };
    const story = renderStory();

    scrollToProgress(0.1);

    const { width, left, top } = story.part("talk").style;
    expect(width).toBe("328px");
    expect(left).toBe("16px");
    expect(top).toBe("40px");
  });

  it("창 너비가 바뀌면 같은 장면에서 말풍선을 다시 맞춘다", () => {
    const story = renderStory();
    scrollToProgress(0.1);
    // 패널(오른쪽 끝 400px)을 뺀 지도 영역 가운데에 최대 폭 420px로 놓인다.
    expect(story.part("talk").style.width).toBe("420px");
    expect(story.part("talk").style.left).toBe("630px");

    setViewport(800, VIEWPORT_HEIGHT);
    stageSize = { width: 800, height: VIEWPORT_HEIGHT };
    window.dispatchEvent(new Event("resize"));
    flushFrames();

    expect(story.part("talk").style.width).toBe("368px");
    expect(story.part("talk").style.left).toBe("416px");
    expect(story.part("question").textContent).toBe(STORY_QUESTION);
  });

  it("언마운트하면 scroll·resize 리스너와 예약한 프레임이 남지 않는다", () => {
    const added = vi.spyOn(window, "addEventListener");
    const removed = vi.spyOn(window, "removeEventListener");
    const story = renderStory();
    window.dispatchEvent(new Event("scroll"));
    expect(frames.size).toBe(1);

    story.unmount();

    for (const type of ["scroll", "resize"]) {
      const listener = added.mock.calls.find(([name]) => name === type)?.[1];
      expect(listener).toBeDefined();
      expect(removed).toHaveBeenCalledWith(type, listener);
    }
    expect(frames.size).toBe(0);
    window.dispatchEvent(new Event("scroll"));
    window.dispatchEvent(new Event("resize"));
    expect(frames.size).toBe(0);
  });
});
