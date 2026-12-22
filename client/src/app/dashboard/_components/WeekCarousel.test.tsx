import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import type { Content } from "@/types/content";

import { WeekCarousel } from "./WeekCarousel";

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

describe("WeekCarousel", () => {
  it("첫 장소의 이름, 지역과 분류, 순서, 상세 링크를 보여 준다", () => {
    render(<WeekCarousel picks={PICKS} />);

    expect(screen.getByRole("heading", { name: "장소 1" })).toBeInTheDocument();
    expect(
      screen.getByText("이번 주 가볼 만한 곳 · 하동 문화"),
    ).toBeInTheDocument();
    expect(screen.getByText("1 / 5")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "장소 1 상세 보기" }),
    ).toHaveAttribute("href", "/contents/1");
    expect(screen.getByRole("link", { name: "추천 더 보기" })).toHaveAttribute(
      "href",
      "/dashboard/for-you",
    );
  });

  it("이전과 다음을 누르면 양끝에서 돌아간다", async () => {
    const user = userEvent.setup();
    render(<WeekCarousel picks={PICKS} />);

    await user.click(screen.getByRole("button", { name: "이전 장소" }));
    expect(screen.getByRole("heading", { name: "장소 5" })).toBeInTheDocument();
    expect(screen.getByText("5 / 5")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "장소 5 상세 보기" }),
    ).toHaveAttribute("href", "/contents/5");

    await user.click(screen.getByRole("button", { name: "다음 장소" }));
    expect(screen.getByRole("heading", { name: "장소 1" })).toBeInTheDocument();
  });

  it("앞뒤 사진만 미리 받고, 본 사진은 그대로 두면서 넓혀 간다", async () => {
    const user = userEvent.setup();
    const { container } = render(<WeekCarousel picks={PICKS} />);
    expect(photos(container)).toEqual(["1", "2", "5"]);

    await user.click(screen.getByRole("button", { name: "다음 장소" }));

    expect(photos(container)).toEqual(["1", "2", "3", "5"]);
    expect(
      container.querySelector<HTMLImageElement>("[data-active] img")?.src,
    ).toContain("2.jpg");
  });

  it("한 곳뿐이면 넘기는 버튼과 순서를 보이지 않는다", () => {
    render(<WeekCarousel picks={[makeContent(1, { category: undefined })]} />);

    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.queryByText("1 / 1")).not.toBeInTheDocument();
    expect(screen.getByText("이번 주 가볼 만한 곳 · 하동")).toBeInTheDocument();
  });
});
