import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { useFestivals } = vi.hoisted(() => ({ useFestivals: vi.fn() }));
vi.mock("@/hooks/useFestivals", () => ({ useFestivals }));

import type { Content } from "@/types/content";

import { FestivalRow } from "./FestivalRow";

const festival = (id: string, address: string): Content => ({
  id,
  name: `축제${id}`,
  region: "HADONG",
  category: "FESTIVAL",
  imageUrl: null,
  address,
});

const festivals = [
  festival("1", "경상남도 하동군 화개면"),
  festival("2", "경상남도 하동군"),
];

describe("FestivalRow", () => {
  beforeEach(() => {
    useFestivals.mockReturnValue({ festivals, isLoading: false });
  });

  it("지역의 축제를 상세로 가는 카드로 보여 준다", () => {
    render(<FestivalRow region="HADONG" />);

    expect(useFestivals).toHaveBeenCalledWith("HADONG");
    expect(
      screen.getByRole("heading", { level: 2, name: "하동 축제" }),
    ).toBeInTheDocument();
    const [first, second] = screen.getAllByRole("link");
    expect(first).toHaveAttribute("href", "/contents/1");
    expect(first).toHaveTextContent("축제1축제 · 화개면");
    expect(second).toHaveTextContent("축제2축제 · 하동");
  });

  it("받는 동안에는 제목과 자리표시를 둔다", () => {
    useFestivals.mockReturnValue({ festivals: [], isLoading: true });
    render(<FestivalRow region="HADONG" />);

    expect(screen.getByRole("heading")).toHaveTextContent("하동 축제");
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    // 터치 화면의 화살표(44px)가 나중에 나와도 아래가 밀리지 않는다.
    expect(screen.getByRole("heading").parentElement).toHaveClass(
      "md:pointer-coarse:min-h-11",
    );
  });

  it("축제가 없거나 받지 못했으면 통째로 뺀다", () => {
    useFestivals.mockReturnValue({ festivals: [], isLoading: false });
    const { container } = render(<FestivalRow region="HADONG" />);

    expect(container).toBeEmptyDOMElement();
  });

  it("넘길 것이 있을 때만 화살표를 두고, 끝에 닿은 쪽은 막는다", async () => {
    let measure = () => {};
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: () => void) {
          measure = callback;
        }
        observe() {}
        disconnect() {}
      },
    );
    render(<FestivalRow region="HADONG" />);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();

    const list = screen.getByRole("list");
    const scrollBy = vi.fn();
    Object.assign(list, { scrollBy });
    Object.defineProperties(list, {
      clientWidth: { value: 300 },
      scrollWidth: { value: 800 },
    });
    act(() => measure());

    const previous = screen.getByRole("button", { name: "앞의 축제" });
    const next = screen.getByRole("button", { name: "다음 축제" });
    expect(previous).toHaveAttribute("aria-disabled", "true");
    expect(next).toHaveAttribute("aria-disabled", "false");

    await userEvent.click(previous);
    expect(scrollBy).not.toHaveBeenCalled();
    await userEvent.click(next);
    expect(scrollBy.mock.calls[0][0].left).toBeGreaterThan(0);

    list.scrollLeft = 500;
    act(() => {
      list.dispatchEvent(new Event("scroll"));
    });
    expect(previous).toHaveAttribute("aria-disabled", "false");
    expect(next).toHaveAttribute("aria-disabled", "true");
    vi.unstubAllGlobals();
  });
});
