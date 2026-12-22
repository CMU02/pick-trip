import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { Content } from "@/types/content";

import { FilmStrip } from "./FilmStrip";

const makeContent = (
  id: string,
  overrides: Partial<Content> = {},
): Content => ({
  id,
  name: `장소 ${id}`,
  region: "HADONG",
  category: "NATURE",
  imageUrl: "https://tong.visitkorea.or.kr/x.jpg",
  address: "경상남도 하동군 화개면 탑리",
  ...overrides,
});

// jsdom은 레이아웃과 scrollBy가 없어 목록의 너비와 스크롤 함수를 심는다.
function renderStrip(stripWidth: number) {
  render(<FilmStrip regionName="하동" contents={[makeContent("1")]} />);
  const strip = screen.getByRole("list");
  const scrollBy = vi.fn();
  Object.defineProperty(strip, "clientWidth", { value: stripWidth });
  Object.defineProperty(strip, "scrollBy", { value: scrollBy });
  return scrollBy;
}

function reduceMotion() {
  const original = window.matchMedia;
  vi.spyOn(window, "matchMedia").mockImplementation((query) => ({
    ...original(query),
    matches: query === "(prefers-reduced-motion: reduce)",
  }));
}

describe("FilmStrip", () => {
  it("지역 이름이 든 제목을 보여 준다", () => {
    render(<FilmStrip regionName="영주" contents={[]} />);

    expect(
      screen.getByRole("heading", { name: /영주부터 가 볼까요/ }),
    ).toBeInTheDocument();
  });

  it("장소마다 상세 링크와 '분류, 읍면동' 설명을 보여 준다", () => {
    render(
      <FilmStrip
        regionName="하동"
        contents={[
          makeContent("11"),
          makeContent("22", {
            category: "FOOD",
            address: "경상남도 하동군 하동읍 읍내리",
          }),
        ]}
      />,
    );

    const first = screen.getByRole("link", { name: /장소 11/ });
    expect(first).toHaveAttribute("href", "/contents/11");
    expect(first).toHaveTextContent("자연, 화개면");
    const second = screen.getByRole("link", { name: /장소 22/ });
    expect(second).toHaveAttribute("href", "/contents/22");
    expect(second).toHaveTextContent("음식, 하동읍");
  });

  it("분류나 읍면동이 없으면 쉼표를 남기지 않는다", () => {
    render(
      <FilmStrip
        regionName="하동"
        contents={[
          makeContent("1", { category: undefined }),
          makeContent("2", { address: "경상남도 하동군" }),
          makeContent("3", { category: undefined, address: "" }),
        ]}
      />,
    );

    const texts = screen.getAllByRole("link").map((link) => link.textContent);
    expect(texts).toEqual(["장소 1화개면", "장소 2자연", "장소 3"]);
  });

  it("다음 사진은 오른쪽으로, 이전 사진은 왼쪽으로 부드럽게 넘긴다", async () => {
    const user = userEvent.setup();
    const scrollBy = renderStrip(500);

    await user.click(screen.getByRole("button", { name: "다음 사진" }));
    expect(scrollBy).toHaveBeenLastCalledWith({
      left: 400,
      behavior: "smooth",
    });

    await user.click(screen.getByRole("button", { name: "이전 사진" }));
    expect(scrollBy).toHaveBeenLastCalledWith({
      left: -400,
      behavior: "smooth",
    });
  });

  it("넓은 화면에서도 한 번에 640px까지만 넘긴다", async () => {
    const user = userEvent.setup();
    const scrollBy = renderStrip(1600);

    await user.click(screen.getByRole("button", { name: "다음 사진" }));

    expect(scrollBy).toHaveBeenLastCalledWith({
      left: 640,
      behavior: "smooth",
    });
  });

  it("동작 줄이기면 움직임 없이 바로 넘긴다", async () => {
    reduceMotion();
    const user = userEvent.setup();
    const scrollBy = renderStrip(500);

    await user.click(screen.getByRole("button", { name: "다음 사진" }));

    expect(scrollBy).toHaveBeenLastCalledWith({ left: 400, behavior: "auto" });
  });
});
