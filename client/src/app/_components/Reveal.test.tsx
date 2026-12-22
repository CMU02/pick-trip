import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Reveal } from "./Reveal";

class FakeIntersectionObserver {
  static instances: FakeIntersectionObserver[] = [];

  targets: Element[] = [];
  isDisconnected = false;

  constructor(private callback: IntersectionObserverCallback) {
    FakeIntersectionObserver.instances.push(this);
  }

  observe(target: Element) {
    this.targets.push(target);
  }

  unobserve() {}

  disconnect() {
    this.isDisconnected = true;
  }

  // 관찰 대상의 위치를 알린다. top은 화면 위 끝에서의 거리다.
  notify(isIntersecting: boolean, top: number) {
    const entry = {
      isIntersecting,
      boundingClientRect: new DOMRect(0, top, 100, 100),
    } as IntersectionObserverEntry;
    act(() => {
      this.callback([entry], this as unknown as IntersectionObserver);
    });
  }
}

const observer = () => FakeIntersectionObserver.instances[0];

const box = () => screen.getByText("담이 소식");

beforeEach(() => {
  FakeIntersectionObserver.instances = [];
  vi.stubGlobal("IntersectionObserver", FakeIntersectionObserver);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Reveal", () => {
  it("화면에 들어오면 나타난 것으로 표시하고 관찰을 멈춘다", () => {
    render(<Reveal>담이 소식</Reveal>);
    expect(box()).not.toHaveAttribute("data-in");
    expect(observer().targets).toEqual([box()]);

    observer().notify(true, 300);

    expect(box()).toHaveAttribute("data-in");
    expect(observer().isDisconnected).toBe(true);
  });

  it("아직 화면 아래에 있으면 표시하지 않고 계속 지켜본다", () => {
    render(<Reveal>담이 소식</Reveal>);

    observer().notify(false, 1200);

    expect(box()).not.toHaveAttribute("data-in");
    expect(observer().isDisconnected).toBe(false);
  });

  it("빠르게 지나쳐 위로 넘어간 것도 나타난 것으로 표시한다", () => {
    render(<Reveal>담이 소식</Reveal>);

    observer().notify(false, -500);

    expect(box()).toHaveAttribute("data-in");
    expect(observer().isDisconnected).toBe(true);
  });

  it("솟아오르는 효과는 부모가 화면에 들어오는지 지켜본다", () => {
    render(
      <section aria-label="부모">
        <Reveal effect="rise">담이 소식</Reveal>
      </section>,
    );

    expect(observer().targets).toEqual([
      screen.getByRole("region", { name: "부모" }),
    ]);

    observer().notify(true, 300);
    expect(box()).toHaveAttribute("data-in");
  });

  it("사라지면 관찰을 해제한다", () => {
    const { unmount } = render(<Reveal>담이 소식</Reveal>);
    expect(observer().isDisconnected).toBe(false);

    unmount();

    expect(observer().isDisconnected).toBe(true);
  });
});
