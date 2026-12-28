import {
  act,
  createEvent,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import type { ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Content } from "@/types/content";

// Next의 링크는 누르면 늘 기본 동작을 막아, 우리가 막은 것과 가를 수 없다.
vi.mock("next/link", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/link")>()),
  default: (props: ComponentProps<"a">) => <a {...props} />,
}));

import { resetLastSeen, WeekCarousel } from "./WeekCarousel";

const makeContent = (id: number, overrides: Partial<Content> = {}) => ({
  id: String(id),
  name: `장소 ${id}`,
  region: "HADONG" as const,
  category: "CULTURE" as const,
  imageUrl: `https://tong.visitkorea.or.kr/${id}.jpg`,
  address: "경상남도 하동군",
  ...overrides,
});

const PICKS = [1, 2, 3, 4, 5].map((id) => makeContent(id));

const photos = (container: HTMLElement) =>
  Array.from(
    container.querySelectorAll("img"),
    (img) => /(\d)\.jpg/.exec(img.src)?.[1],
  );

const shown = () => screen.getByRole("heading").textContent;
const card = () => screen.getByRole("region", { name: "이번 주 가볼 만한 곳" });
const photo = () => screen.getByRole("link", { name: /상세 보기/ });
const live = () => screen.getByRole("heading").parentElement;
const button = (name: string) => screen.getByRole("button", { name });
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

function setVisibility(state: DocumentVisibilityState) {
  vi.spyOn(document, "visibilityState", "get").mockReturnValue(state);
  act(() => void document.dispatchEvent(new Event("visibilitychange")));
}

// jsdom에는 PointerEvent가 없어 좌표와 종류를 직접 붙인다.
function firePointer(
  type: "pointerDown" | "pointerUp" | "pointerCancel",
  init: { x: number; y: number; pointerType: string },
) {
  const event = createEvent[type](photo());
  Object.defineProperties(event, {
    clientX: { value: init.x },
    clientY: { value: init.y },
    pointerType: { value: init.pointerType },
  });
  fireEvent(photo(), event);
}

function swipe(
  dx: number,
  dy = 0,
  {
    pointerType = "touch",
    end = "pointerUp",
  }: { pointerType?: string; end?: "pointerUp" | "pointerCancel" } = {},
) {
  firePointer("pointerDown", { x: 200, y: 200, pointerType });
  firePointer(end, { x: 200 + dx, y: 200 + dy, pointerType });
}

describe("WeekCarousel", () => {
  beforeEach(() => {
    resetLastSeen();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("첫 장소의 이름, 지역과 분류, 상세 링크와 지역의 탐색 링크를 보여 준다", () => {
    render(<WeekCarousel picks={PICKS} />);

    expect(shown()).toBe("장소 1");
    expect(
      screen.getByText("이번 주 가볼 만한 곳 · 하동 문화"),
    ).toBeInTheDocument();
    expect(photo()).toHaveAttribute("href", "/contents/1");
    expect(
      screen.getByRole("link", { name: "하동에서 더 보기" }),
    ).toHaveAttribute("href", "/explore?region=HADONG");
  });

  it("이전과 다음을 누르면 양끝에서 돌아간다", () => {
    render(<WeekCarousel picks={PICKS} />);

    fireEvent.click(button("이전 장소"));
    expect(shown()).toBe("장소 5");
    expect(photo()).toHaveAttribute("href", "/contents/5");

    fireEvent.click(button("다음 장소"));
    expect(shown()).toBe("장소 1");
  });

  it("점을 누르면 그 장소로 가고 지금 보는 점을 알려 준다", () => {
    render(<WeekCarousel picks={PICKS} />);
    expect(button("장소 1 보기")).toHaveAttribute("aria-current", "true");

    fireEvent.click(button("장소 4 보기"));

    expect(shown()).toBe("장소 4");
    expect(button("장소 4 보기")).toHaveAttribute("aria-current", "true");
    expect(button("장소 1 보기")).not.toHaveAttribute("aria-current");
  });

  it("앞뒤 사진만 미리 받고, 본 사진은 그대로 두면서 넓혀 간다", () => {
    const { container } = render(<WeekCarousel picks={PICKS} />);
    expect(photos(container)).toEqual(["1", "2", "5"]);

    fireEvent.click(button("다음 장소"));

    expect(photos(container)).toEqual(["1", "2", "3", "5"]);
    expect(
      container.querySelector<HTMLImageElement>("[data-active] img")?.src,
    ).toContain("2.jpg");
  });

  it("멀리 떨어진 점을 눌러도 있던 칸이 켜져 사진이 떠오른다", () => {
    const { container } = render(<WeekCarousel picks={PICKS} />);
    const slides = Array.from(photo().children);
    expect(slides).toHaveLength(5);
    expect(slides[3]).toBeEmptyDOMElement();

    fireEvent.click(button("장소 4 보기"));

    expect(container.querySelector("[data-active]")).toBe(slides[3]);
    expect(slides[3].querySelector("img")?.src).toContain("4.jpg");
  });

  it("손으로 넘긴 뒤 다녀오면 보던 곳에 멈춰 있다", () => {
    const { unmount } = render(<WeekCarousel picks={PICKS} />);
    fireEvent.click(button("장소 4 보기"));
    unmount();

    const { container } = render(<WeekCarousel picks={PICKS} />);

    expect(shown()).toBe("장소 4");
    expect(photos(container)).toEqual(["3", "4", "5"]);
    wait(20_000);
    expect(shown()).toBe("장소 4");
  });

  it("저절로 넘어가던 중에 다녀오면 보던 곳에서 이어서 넘어간다", () => {
    const { unmount } = render(<WeekCarousel picks={PICKS} />);
    wait(5_000);
    unmount();

    render(<WeekCarousel picks={PICKS} />);

    expect(shown()).toBe("장소 2");
    wait(5_000);
    expect(shown()).toBe("장소 3");
  });

  it("다녀온 사이 보던 곳이 추천에서 빠졌으면 처음부터 보인다", () => {
    const { unmount } = render(<WeekCarousel picks={PICKS} />);
    fireEvent.click(button("장소 4 보기"));
    unmount();

    render(<WeekCarousel picks={PICKS.slice(0, 3)} />);

    expect(shown()).toBe("장소 1");
  });

  it("5초마다 넘어가고 끝에서 처음으로 돌아간다", () => {
    render(<WeekCarousel picks={PICKS.slice(0, 2)} />);

    wait(4_900);
    expect(shown()).toBe("장소 1");
    wait(100);
    expect(shown()).toBe("장소 2");
    wait(5_000);
    expect(shown()).toBe("장소 1");
  });

  it("저절로 넘어가는 동안에는 낭독하지 않고, 멈추면 낭독한다", () => {
    render(<WeekCarousel picks={PICKS} />);
    expect(live()).toHaveAttribute("aria-live", "off");

    act(() => button("다음 장소").focus());
    expect(live()).toHaveAttribute("aria-live", "polite");
  });

  it("마우스를 올린 동안 멈추고 떠나면 다시 넘어간다", () => {
    render(<WeekCarousel picks={PICKS} />);

    fireEvent.pointerEnter(card());
    wait(20_000);
    expect(shown()).toBe("장소 1");

    fireEvent.pointerLeave(card());
    wait(5_000);
    expect(shown()).toBe("장소 2");
  });

  it("초점이 카드 안에서 옮겨 다니는 동안 멈추고 나가면 다시 넘어간다", () => {
    render(<WeekCarousel picks={PICKS} />);

    act(() => button("이전 장소").focus());
    act(() => button("다음 장소").focus());
    wait(20_000);
    expect(shown()).toBe("장소 1");

    act(() => button("다음 장소").blur());
    wait(5_000);
    expect(shown()).toBe("장소 2");
  });

  it("탭이 보이지 않는 동안 멈춘다", () => {
    render(<WeekCarousel picks={PICKS} />);

    setVisibility("hidden");
    wait(20_000);
    expect(shown()).toBe("장소 1");

    setVisibility("visible");
    wait(5_000);
    expect(shown()).toBe("장소 2");
  });

  it("동작 줄이기를 켜면 저절로 넘어가지 않는다", () => {
    const original = window.matchMedia;
    vi.spyOn(window, "matchMedia").mockImplementation((query) => ({
      ...original(query),
      matches: query === "(prefers-reduced-motion: reduce)",
    }));
    render(<WeekCarousel picks={PICKS} />);

    wait(20_000);

    expect(shown()).toBe("장소 1");
  });

  it.each([
    ["화살표", () => fireEvent.click(button("다음 장소"))],
    ["점", () => fireEvent.click(button("장소 2 보기"))],
    ["손", () => swipe(-80)],
  ])("%s으로 넘기면 저절로 넘어가지 않는다", (_, move) => {
    render(<WeekCarousel picks={PICKS} />);

    move();
    expect(shown()).toBe("장소 2");
    wait(20_000);

    expect(shown()).toBe("장소 2");
  });

  it("밀고 뗀 자리가 눌려도 상세를 열지 않고, 그냥 누르면 연다", () => {
    render(<WeekCarousel picks={PICKS} />);
    // 막았는지만 보고 이동은 여기서 멈춘다. jsdom은 이동하지 못한다.
    const isClickBlocked = (detail = 1) => {
      let isBlocked = false;
      const stop = (event: Event) => {
        isBlocked = event.defaultPrevented;
        event.preventDefault();
      };
      document.addEventListener("click", stop, { once: true });
      fireEvent.click(photo(), { detail });
      return isBlocked;
    };

    swipe(-80);
    expect(isClickBlocked()).toBe(true);
    swipe(0);
    expect(isClickBlocked()).toBe(false);

    // 키보드로 연 것은 앞서 밀었더라도 막지 않는다.
    swipe(-80);
    expect(isClickBlocked(0)).toBe(false);
  });

  it("오른쪽으로 밀면 앞 장소로 돌아간다", () => {
    render(<WeekCarousel picks={PICKS} />);

    swipe(80);

    expect(shown()).toBe("장소 5");
  });

  it.each([
    ["조금만 움직였을 때", () => swipe(-20)],
    ["화면을 위아래로 넘길 때", () => swipe(-60, 200)],
    [
      "브라우저가 스크롤로 가져갔을 때",
      () => swipe(-80, 0, { end: "pointerCancel" }),
    ],
    ["마우스로 끌 때", () => swipe(-80, 0, { pointerType: "mouse" })],
  ])("%s는 넘기지 않는다", (_, move) => {
    render(<WeekCarousel picks={PICKS} />);

    move();

    expect(shown()).toBe("장소 1");
  });

  it("추천 수가 줄어도 마지막 장소를 보여 주고 이어서 넘어간다", () => {
    const { container, rerender } = render(<WeekCarousel picks={PICKS} />);
    fireEvent.click(button("이전 장소"));

    rerender(<WeekCarousel picks={PICKS.slice(0, 3)} />);

    expect(shown()).toBe("장소 3");
    expect(
      container.querySelector<HTMLImageElement>("[data-active] img")?.src,
    ).toContain("3.jpg");
    fireEvent.click(button("다음 장소"));
    expect(shown()).toBe("장소 1");
  });

  it("한 곳뿐이면 넘기는 버튼과 점이 없고 넘어가지 않는다", () => {
    render(<WeekCarousel picks={[makeContent(1, { category: undefined })]} />);

    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.getByText("이번 주 가볼 만한 곳 · 하동")).toBeInTheDocument();
    swipe(-80);
    wait(20_000);
    expect(shown()).toBe("장소 1");
    expect(vi.getTimerCount()).toBe(0);
  });
});
