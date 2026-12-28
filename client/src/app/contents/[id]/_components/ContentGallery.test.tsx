import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ContentGallery } from "./ContentGallery";

const WIDTH = 400;
const PHOTOS = [1, 2, 3].map((n) => `https://example.com/${n}.jpg`);

const trackOf = (region: string) =>
  screen
    .getByRole("region", { name: region })
    .querySelector(".snap-x") as HTMLElement;
const photoButton = (n: number) =>
  screen.getByRole("button", { name: `쌍계사 사진 ${n} 크게 보기` });

describe("ContentGallery", () => {
  beforeEach(() => {
    // jsdom은 배치와 scrollTo가 없다. 움직임을 끝낸 자리로 바로 옮긴다.
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(
      WIDTH,
    );
    Element.prototype.scrollTo = function scrollTo(
      this: Element,
      options?: ScrollToOptions | number,
    ) {
      if (typeof options === "object") this.scrollLeft = options.left ?? 0;
      fireEvent.scroll(this);
    } as typeof Element.prototype.scrollTo;
  });

  it("사진이 없으면 분류 그림만 보인다", () => {
    const { container } = render(<ContentGallery photos={[]} name="쌍계사" />);

    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(container.querySelector("svg")).toBeInTheDocument();
  });

  it("사진이 한 장이면 화살표와 번호가 없다", () => {
    render(<ContentGallery photos={PHOTOS.slice(0, 1)} name="쌍계사" />);

    expect(screen.getByRole("button")).toHaveAccessibleName(
      "쌍계사 사진 크게 보기",
    );
    expect(screen.queryByText("1 / 1")).not.toBeInTheDocument();
  });

  it("첫 장만 미루지 않고 받는다", () => {
    const { container } = render(
      <ContentGallery photos={PHOTOS} name="쌍계사" />,
    );

    expect(
      [...container.querySelectorAll("img")].map((img) =>
        img.getAttribute("loading"),
      ),
    ).toEqual([null, "lazy", "lazy"]);
  });

  it("화살표로 넘기고 끝에서는 반대쪽으로 돈다", async () => {
    render(<ContentGallery photos={PHOTOS} name="쌍계사" />);

    await userEvent.click(screen.getByRole("button", { name: "다음 사진" }));
    expect(screen.getByText("2 / 3")).toBeInTheDocument();
    expect(trackOf("사진").scrollLeft).toBe(WIDTH);

    const previous = screen.getByRole("button", { name: "이전 사진" });
    await userEvent.click(previous);
    await userEvent.click(previous);
    expect(screen.getByText("3 / 3")).toBeInTheDocument();
  });

  it("다시 그리기 전에 거듭 눌러도 그만큼 넘어간다", () => {
    render(<ContentGallery photos={PHOTOS} name="쌍계사" />);
    const next = screen.getByRole("button", { name: "다음 사진" });

    act(() => {
      next.click();
      next.click();
    });

    expect(screen.getByText("3 / 3")).toBeInTheDocument();
  });

  it("폭이 바뀌어도 보던 사진에 다시 맞춘다", async () => {
    let notify = () => {};
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: () => void) {
          notify = callback;
        }
        observe() {}
        disconnect() {}
      },
    );
    render(<ContentGallery photos={PHOTOS} name="쌍계사" />);
    await userEvent.click(screen.getByRole("button", { name: "다음 사진" }));

    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(900);
    act(() => notify());

    expect(trackOf("사진").scrollLeft).toBe(900);
    expect(screen.getByText("2 / 3")).toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it("손으로 넘긴 만큼 번호가 바뀐다", () => {
    render(<ContentGallery photos={PHOTOS} name="쌍계사" />);
    const track = trackOf("사진");

    track.scrollLeft = WIDTH * 1.9;
    fireEvent.scroll(track);

    expect(screen.getByText("3 / 3")).toBeInTheDocument();
  });

  it("화살표로 넘어가는 동안에는 지나는 자리로 번호가 되돌아가지 않는다", async () => {
    Element.prototype.scrollTo = () => {};
    render(<ContentGallery photos={PHOTOS} name="쌍계사" />);
    const track = trackOf("사진");
    await userEvent.click(screen.getByRole("button", { name: "다음 사진" }));

    track.scrollLeft = 20;
    fireEvent.scroll(track);
    expect(screen.getByText("2 / 3")).toBeInTheDocument();

    // 손을 대면 그때부터는 손을 따른다.
    fireEvent.pointerDown(track);
    fireEvent.scroll(track);
    expect(screen.getByText("1 / 3")).toBeInTheDocument();
  });

  it("좌우 키로 넘기면 초점도 보이는 사진으로 옮긴다", async () => {
    render(<ContentGallery photos={PHOTOS} name="쌍계사" />);
    await userEvent.tab();
    expect(photoButton(1)).toHaveFocus();

    await userEvent.keyboard("{ArrowRight}");
    expect(photoButton(2)).toHaveFocus();
    expect(photoButton(1)).toHaveAttribute("tabindex", "-1");

    // 브라우저의 뒤로 가기는 가로채지 않는다.
    await userEvent.keyboard("{Alt>}{ArrowLeft}{/Alt}");
    expect(photoButton(2)).toHaveFocus();
  });

  it("사진을 누르면 그 사진부터 크게 보고, Esc로 닫으면 초점이 돌아온다", async () => {
    render(<ContentGallery photos={PHOTOS} name="쌍계사" />);
    await userEvent.click(screen.getByRole("button", { name: "다음 사진" }));
    await userEvent.click(photoButton(2));

    const dialog = screen.getByRole("dialog", { name: "쌍계사 사진" });
    expect(within(dialog).getByText("2 / 3")).toBeInTheDocument();
    expect(trackOf("크게 본 사진").scrollLeft).toBe(WIDTH);

    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(photoButton(2)).toHaveFocus();
  });

  it("크게 보며 좌우 키로 한 장씩 넘기고, 닫으면 그 사진이 보인다", async () => {
    render(<ContentGallery photos={PHOTOS} name="쌍계사" />);
    await userEvent.click(photoButton(1));
    const dialog = screen.getByRole("dialog");

    await userEvent.keyboard("{ArrowRight}");
    expect(within(dialog).getByText("2 / 3")).toBeInTheDocument();

    await userEvent.click(within(dialog).getByRole("button", { name: "닫기" }));
    expect(screen.getByText("2 / 3")).toBeInTheDocument();
    expect(trackOf("사진").scrollLeft).toBe(WIDTH);
    expect(photoButton(2)).toHaveFocus();
  });
});
